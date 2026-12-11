import './styles/main.css';
import { stripEnclosingQuotes, type CardFormat } from './card/layout';
import { exportCanvasPngBlob, renderVerdictCard } from './card/renderer';
import { PROVIDER_CONFIGS, PROVIDER_LIST } from './config/providers';
import { getDemoMatch } from './demo';
import { t, type TranslationKey } from './i18n';
import { runAiJudge, type JudgeProgressEvent } from './judge/orchestrator';
import { JudgeSchemaError } from './judge/schema';
import {
  canEndEarly,
  confirmPassDevice,
  countChars,
  createMatchState,
  endAndJudgeNow,
  getDefaultCharLimit,
  getSpeakerName,
  getTurnInfo,
  isAiTurn,
  submitSpeech,
  validateSpeechText,
} from './match/engine';
import { buildDebaterMessages, type PromptMessage } from './prompts';
import {
  buildProviderRequestPreview,
  callProviderChat,
  ProviderClientError,
} from './providers/client';
import {
  clearMatchHistory,
  deleteMatchFromHistory,
  forgetApiKeys,
  loadApiKeys,
  loadMatchHistory,
  loadSettings,
  saveApiKeys,
  saveMatchToHistory,
  saveSettings,
  type StoredKeys,
} from './storage';
import {
  BUILTIN_TOPICS,
  createCustomTopic,
  screenCustomTopic,
} from './topics';
import {
  CRITERIA_KEYS,
  type AppSettings,
  type GameMode,
  type Lang,
  type MatchConfig,
  type MatchState,
  type ModelTarget,
  type NormalizedVerdict,
  type ProviderId,
  type RequestPreviewData,
  type SavedMatchRecord,
  type Side,
  type SpeechTurn,
} from './types';
import { createBrandEmblem, el } from './ui/dom';
import { DictationController, isSpeechDictationSupported } from './ui/speech';

type ActiveModal = 'none' | 'settings' | 'history' | 'preview';

interface PendingPreview {
  data: RequestPreviewData;
  resolve: () => void;
  reject: (reason?: unknown) => void;
}

class RebuttalRallyApp {
  private root: HTMLElement;
  private settings: AppSettings;
  private keys: StoredKeys;
  private keySource: 'local' | 'session' | 'none';
  private history: SavedMatchRecord[];

  // Setup state
  private setupMode: GameMode = 'ai';
  private selectedTopicId = BUILTIN_TOPICS[0]!.id;
  private useCustomTopic = false;
  private customTopicText = '';
  private customProText = '';
  private customConText = '';
  private humanSide: Side = 'pro';
  private proNameInput = '';
  private conNameInput = '';
  private setupNotice = '';

  // Active match state
  private match: MatchState | null = null;
  private verdict: NormalizedVerdict | null = null;
  private draftText = '';
  private matchError = '';
  private judgeStage: JudgeProgressEvent = 'judging';
  private demoAllSpeeches: SpeechTurn[] = [];
  private demoVerdict: NormalizedVerdict | null = null;
  private showTranscriptOnVerdict = false;
  private cardFormat: CardFormat = 'portrait';
  private cardStatusMsg = '';

  // Timer & dictation
  private timerRemaining = 0;
  private timerHandle: number | null = null;
  private dictation = new DictationController();

  // Modal & preview
  private modal: ActiveModal = 'none';
  private showKeyPlain = false;
  private keyStatusFeedback = '';
  private previewApprovedSession = false;
  private pendingPreview: PendingPreview | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.settings = loadSettings();
    const loadedKeys = loadApiKeys(this.settings.rememberKey);
    this.keys = loadedKeys.keys;
    this.keySource = loadedKeys.source;
    this.history = loadMatchHistory();
    this.applyDefaultNames();
    this.render();
  }

  private get uiLang(): Lang {
    return this.settings.uiLang;
  }

  private applyDefaultNames(): void {
    const lang = this.settings.debateLang;
    if (this.setupMode === 'ai') {
      if (this.humanSide === 'pro') {
        this.proNameInput = t(lang, 'setup.defaultHumanName');
        this.conNameInput = t(lang, 'setup.defaultAiName');
      } else {
        this.proNameInput = t(lang, 'setup.defaultAiName');
        this.conNameInput = t(lang, 'setup.defaultHumanName');
      }
    } else {
      this.proNameInput = t(lang, 'setup.defaultProFriend');
      this.conNameInput = t(lang, 'setup.defaultConFriend');
    }
  }

  private clearTurnTimer(): void {
    if (this.timerHandle !== null) {
      window.clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
  }

  private startTurnTimerIfNeeded(): void {
    this.clearTurnTimer();
    if (
      !this.match ||
      this.match.config.isDemo ||
      this.match.stage !== 'input' ||
      this.match.config.turnTimerSec <= 0
    ) {
      this.timerRemaining = 0;
      return;
    }
    this.timerRemaining = this.match.config.turnTimerSec;
    this.timerHandle = window.setInterval(() => {
      if (this.timerRemaining > 0) {
        this.timerRemaining -= 1;
        const badge = document.getElementById('turn-timer-badge');
        if (badge) {
          badge.textContent =
            this.timerRemaining > 0
              ? t(this.uiLang, 'match.timerLeft', { s: this.timerRemaining })
              : t(this.uiLang, 'match.timerExpired');
        }
      } else {
        this.clearTurnTimer();
      }
    }, 1000);
  }

  private formatProviderError(err: unknown): string {
    if (err instanceof JudgeSchemaError) {
      return t(this.uiLang, 'error.invalidJudgeJson');
    }
    if (err instanceof ProviderClientError) {
      switch (err.code) {
        case 'missing_key':
          return t(this.uiLang, 'error.missingKey');
        case 'auth':
          return t(this.uiLang, 'error.auth', { status: err.status ?? 401 });
        case 'rate_limit':
          return t(this.uiLang, 'error.rateLimit');
        case 'timeout':
          return t(this.uiLang, 'error.timeout', {
            seconds: err.detail ?? '45',
          });
        case 'cors_or_network':
          return t(this.uiLang, 'error.corsOrNetwork', {
            host: err.host ?? 'provider',
          });
        case 'empty_output':
          return t(this.uiLang, 'error.emptyModelOutput');
        case 'http':
          return t(this.uiLang, 'error.http', {
            status: err.status ?? 500,
            detail: err.detail ?? '',
          });
      }
    }
    return err instanceof Error ? err.message : String(err);
  }

  private getEffectiveJudgeConfig(): { target: ModelTarget; apiKey: string } {
    if (this.settings.useSeparateJudge) {
      return {
        target: this.settings.judgeTarget,
        apiKey: this.keys.judgeKey.trim() || this.keys.primaryKey.trim(),
      };
    }
    return {
      target: this.settings.debaterTarget,
      apiKey: this.keys.primaryKey.trim(),
    };
  }

  private async ensureFirstRequestPreview(
    target: ModelTarget,
    apiKey: string,
    purpose: RequestPreviewData['purpose'],
    messages: PromptMessage[],
    jsonMode: boolean,
  ): Promise<void> {
    if (this.previewApprovedSession) {
      return;
    }
    const preview = buildProviderRequestPreview({
      target,
      apiKey,
      messages,
      purpose,
      jsonMode,
    });
    await new Promise<void>((resolve, reject) => {
      this.pendingPreview = { data: preview, resolve, reject };
      this.modal = 'preview';
      this.render();
    });
  }

  private handleStartMatch(): void {
    this.setupNotice = '';
    if (
      this.setupMode === 'ai' &&
      this.settings.debaterTarget.provider !== 'custom' &&
      !this.keys.primaryKey.trim()
    ) {
      this.setupNotice = t(this.uiLang, 'setup.needKeyNotice');
      this.modal = 'settings';
      this.render();
      return;
    }

    const judgeCfg = this.getEffectiveJudgeConfig();
    if (
      judgeCfg.target.provider !== 'custom' &&
      !judgeCfg.apiKey.trim()
    ) {
      this.setupNotice = t(this.uiLang, 'setup.needKeyNotice');
      this.modal = 'settings';
      this.render();
      return;
    }

    const topic = this.useCustomTopic
      ? createCustomTopic(
          this.customTopicText.trim() ||
            (this.settings.debateLang === 'zh-Hans'
              ? '猫和狗谁更擅长职场摸鱼？'
              : 'Are cats or dogs better at pretending to work?'),
          this.settings.debateLang,
          this.customProText,
          this.customConText,
        )
      : BUILTIN_TOPICS.find((item) => item.id === this.selectedTopicId) ??
        BUILTIN_TOPICS[0]!;

    const proFallback =
      this.setupMode === 'ai'
        ? this.humanSide === 'pro'
          ? t(this.settings.debateLang, 'setup.defaultHumanName')
          : t(this.settings.debateLang, 'setup.defaultAiName')
        : t(this.settings.debateLang, 'setup.defaultProFriend');

    const conFallback =
      this.setupMode === 'ai'
        ? this.humanSide === 'con'
          ? t(this.settings.debateLang, 'setup.defaultHumanName')
          : t(this.settings.debateLang, 'setup.defaultAiName')
        : t(this.settings.debateLang, 'setup.defaultConFriend');

    const config: MatchConfig = {
      mode: this.setupMode,
      topic,
      debateLang: this.settings.debateLang,
      rounds: this.settings.rounds,
      charLimit: this.settings.useCharLimit
        ? getDefaultCharLimit(this.settings.debateLang)
        : 0,
      turnTimerSec: this.settings.turnTimerSec,
      humanSide: this.humanSide,
      proName: this.proNameInput.trim() || proFallback,
      conName: this.conNameInput.trim() || conFallback,
    };

    this.match = createMatchState(config);
    this.verdict = null;
    this.draftText = '';
    this.matchError = '';
    this.demoAllSpeeches = [];
    this.demoVerdict = null;
    this.showTranscriptOnVerdict = false;
    this.cardStatusMsg = '';
    this.render();

    if (this.match.stage === 'ai_thinking') {
      void this.runAiDebaterTurn();
    } else {
      this.startTurnTimerIfNeeded();
    }
  }

  private startDemo(demoId: 'demo-tofu' | 'demo-aliens', jumpToVerdict: boolean): void {
    this.clearTurnTimer();
    this.dictation.stop();
    const bundle = getDemoMatch(demoId, this.uiLang);
    this.demoAllSpeeches = bundle.speeches;
    this.demoVerdict = bundle.verdict;
    this.matchError = '';
    this.draftText = '';
    this.cardStatusMsg = '';
    this.showTranscriptOnVerdict = false;

    if (jumpToVerdict) {
      this.match = {
        id: `demo-${demoId}-${Date.now()}`,
        config: bundle.config,
        stage: 'verdict',
        speeches: bundle.speeches,
        currentTurnIndex: bundle.speeches.length,
        startedAt: bundle.speeches[0]?.timestamp ?? Date.now(),
        endedAt: Date.now(),
      };
      this.verdict = bundle.verdict;
      this.render();
      return;
    }

    // Start step-by-step replay showing the first turn immediately
    const firstSpeeches = bundle.speeches.slice(0, 1);
    this.match = {
      id: `demo-${demoId}-${Date.now()}`,
      config: bundle.config,
      stage: 'input',
      speeches: firstSpeeches,
      currentTurnIndex: firstSpeeches.length,
      startedAt: bundle.speeches[0]?.timestamp ?? Date.now(),
    };
    this.verdict = null;
    this.render();
  }

  private advanceDemoStep(): void {
    if (!this.match || !this.match.config.isDemo) return;
    const nextCount = this.match.speeches.length + 1;
    if (nextCount >= this.demoAllSpeeches.length) {
      this.finishDemoVerdict();
      return;
    }
    this.match = {
      ...this.match,
      speeches: this.demoAllSpeeches.slice(0, nextCount),
      currentTurnIndex: nextCount,
    };
    this.render();
  }

  private finishDemoVerdict(): void {
    if (!this.match || !this.match.config.isDemo || !this.demoVerdict) return;
    this.match = {
      ...this.match,
      speeches: this.demoAllSpeeches,
      currentTurnIndex: this.demoAllSpeeches.length,
      stage: 'verdict',
      endedAt: Date.now(),
    };
    this.verdict = this.demoVerdict;
    this.render();
  }

  private handleHumanSubmit(): void {
    if (!this.match || this.match.stage !== 'input') return;
    this.matchError = '';

    const check = validateSpeechText(
      this.draftText,
      this.match.config.charLimit,
      this.match.config.charLimit > 0,
    );
    if (!check.ok) {
      this.matchError =
        check.error === 'empty'
          ? t(this.uiLang, 'error.speechEmpty')
          : t(this.uiLang, 'error.speechTooLong');
      this.render();
      return;
    }

    this.dictation.stop();
    this.clearTurnTimer();
    this.match = submitSpeech(this.match, check.trimmed, {
      enforceLimit: this.match.config.charLimit > 0,
    });
    this.draftText = '';
    this.render();

    if (this.match.stage === 'ai_thinking') {
      void this.runAiDebaterTurn();
    } else if (this.match.stage === 'judging') {
      void this.runJudgePhase();
    } else if (this.match.stage === 'input') {
      this.startTurnTimerIfNeeded();
    }
  }

  private async runAiDebaterTurn(): Promise<void> {
    if (!this.match || this.match.stage !== 'ai_thinking') return;
    this.matchError = '';
    const currentMatch = this.match;
    const { round, phase, side } = getTurnInfo(
      currentMatch.currentTurnIndex,
      currentMatch.config.rounds,
    );
    const messages = buildDebaterMessages({
      config: currentMatch.config,
      speeches: currentMatch.speeches,
      aiSide: side,
      round,
      phase,
    });

    try {
      await this.ensureFirstRequestPreview(
        this.settings.debaterTarget,
        this.keys.primaryKey,
        'debater',
        messages,
        false,
      );

      const reply = await callProviderChat({
        target: this.settings.debaterTarget,
        apiKey: this.keys.primaryKey,
        messages,
        temperature: 0.85,
        maxTokens: 550,
      });

      if (!this.match || this.match.id !== currentMatch.id) return;
      this.match = submitSpeech(this.match, reply, { enforceLimit: false });
      this.render();

      if (this.match.stage === 'judging') {
        void this.runJudgePhase();
      } else {
        this.startTurnTimerIfNeeded();
      }
    } catch (err) {
      if (err === 'preview_cancelled') {
        this.matchError =
          this.uiLang === 'zh-Hans'
            ? '你取消了发送请求，可点击下方按钮重试。'
            : 'Request cancelled. Click Retry when ready.';
      } else {
        this.matchError = this.formatProviderError(err);
      }
      this.render();
    }
  }

  private handleEndEarly(): void {
    if (!this.match || !canEndEarly(this.match)) return;
    this.dictation.stop();
    this.clearTurnTimer();
    this.matchError = '';
    this.match = endAndJudgeNow(this.match);
    this.render();
    void this.runJudgePhase();
  }

  private async runJudgePhase(): Promise<void> {
    if (!this.match || this.match.stage !== 'judging') return;
    const currentMatch = this.match;
    this.matchError = '';
    this.judgeStage = 'judging';
    this.render();

    const judgeCfg = this.getEffectiveJudgeConfig();

    try {
      const result = await runAiJudge({
        config: currentMatch.config,
        speeches: currentMatch.speeches,
        target: judgeCfg.target,
        apiKey: judgeCfg.apiKey,
        onProgress: (stage) => {
          this.judgeStage = stage;
          this.render();
        },
        ensurePreviewApproved: (purpose, messages, jsonMode) =>
          this.ensureFirstRequestPreview(
            judgeCfg.target,
            judgeCfg.apiKey,
            purpose,
            messages,
            jsonMode,
          ),
      });

      if (!this.match || this.match.id !== currentMatch.id) return;
      this.verdict = result;
      this.match = {
        ...this.match,
        stage: 'verdict',
        endedAt: Date.now(),
      };

      const record: SavedMatchRecord = {
        id: this.match.id,
        createdAt: this.match.endedAt ?? Date.now(),
        config: this.match.config,
        speeches: this.match.speeches,
        verdict: result,
      };
      this.history = saveMatchToHistory(record);
      this.render();
    } catch (err) {
      if (err === 'preview_cancelled') {
        this.matchError =
          this.uiLang === 'zh-Hans'
            ? '已取消请求发送。点击“重新裁决”即可继续。'
            : 'Request cancelled. Click Retry judging when ready.';
      } else {
        this.matchError = this.formatProviderError(err);
      }
      this.render();
    }
  }

  private resetToLobby(): void {
    this.clearTurnTimer();
    this.dictation.stop();
    this.match = null;
    this.verdict = null;
    this.draftText = '';
    this.matchError = '';
    this.cardStatusMsg = '';
    this.render();
  }

  private render(): void {
    const lang = this.uiLang;
    document.documentElement.lang = lang === 'zh-Hans' ? 'zh-CN' : 'en';
    document.title = t(lang, 'app.title');

    this.root.textContent = '';

    const shell = el('div', { className: 'app-shell' });
    shell.appendChild(this.renderTopbar());

    const main = el('main', { className: 'main-container' });
    if (!this.match) {
      main.appendChild(this.renderLobby());
    } else if (this.match.stage === 'verdict' && this.verdict) {
      main.appendChild(this.renderVerdictScreen());
    } else {
      main.appendChild(this.renderArenaScreen());
    }
    shell.appendChild(main);
    shell.appendChild(this.renderFooter());

    if (this.modal === 'settings') {
      shell.appendChild(this.renderSettingsModal());
    } else if (this.modal === 'history') {
      shell.appendChild(this.renderHistoryModal());
    } else if (this.modal === 'preview' && this.pendingPreview) {
      shell.appendChild(this.renderPreviewModal(this.pendingPreview.data));
    }

    this.root.appendChild(shell);

    if (this.match?.stage === 'verdict' && this.verdict) {
      const canvas = document.getElementById('verdict-canvas') as HTMLCanvasElement | null;
      if (canvas) {
        renderVerdictCard(canvas, {
          format: this.cardFormat,
          lang: this.match.config.debateLang,
          config: this.match.config,
          verdict: this.verdict,
          dateTimestamp: this.match.endedAt ?? Date.now(),
        });
      }
    }
  }

  private renderTopbar(): HTMLElement {
    const lang = this.uiLang;
    const header = el('header', { className: 'topbar' });
    const inner = el('div', { className: 'topbar-inner' });

    const brandBtn = el(
      'button',
      {
        type: 'button',
        className: 'brand-btn',
        onClick: () => this.resetToLobby(),
      },
      createBrandEmblem(),
      el(
        'span',
        null,
        el('span', { className: 'brand-title' }, t(lang, 'app.brand')),
        el('span', { className: 'brand-sub' }, t(lang, 'app.subtitle')),
      ),
    );

    const actions = el('div', { className: 'topbar-actions' });

    const langSelect = el(
      'select',
      {
        className: 'lang-select',
        'aria-label': t(lang, 'app.langLabel'),
        onChange: (ev: Event) => {
          const val = (ev.target as HTMLSelectElement).value as Lang;
          this.settings = {
            ...this.settings,
            uiLang: val,
            debateLang: val,
          };
          saveSettings(this.settings);
          this.applyDefaultNames();
          this.render();
        },
      },
      el('option', { value: 'zh-Hans', selected: lang === 'zh-Hans' }, t(lang, 'app.langZh')),
      el('option', { value: 'en', selected: lang === 'en' }, t(lang, 'app.langEn')),
    );

    if (this.match) {
      actions.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            onClick: () => this.resetToLobby(),
          },
          t(lang, 'app.backHome'),
        ),
      );
    }

    actions.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          onClick: () => {
            this.modal = 'history';
            this.render();
          },
        },
        `${t(lang, 'app.historyBtn')} (${this.history.length})`,
      ),
    );

    actions.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          onClick: () => {
            this.keyStatusFeedback = '';
            this.modal = 'settings';
            this.render();
          },
        },
        t(lang, 'app.settingsBtn'),
      ),
    );

    actions.appendChild(langSelect);
    inner.appendChild(brandBtn);
    inner.appendChild(actions);
    header.appendChild(inner);
    return header;
  }

  private renderLobby(): HTMLElement {
    const lang = this.uiLang;
    const container = el('div', { className: 'arena-stack' });

    // Hero + Offline demos
    const hero = el(
      'section',
      { className: 'card hero-banner' },
      el('h1', null, t(lang, 'app.title')),
      el('p', null, t(lang, 'app.tagline')),
    );
    container.appendChild(hero);

    const demos = el(
      'section',
      { className: 'card card-cream' },
      el(
        'div',
        { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;' },
        el('h2', { style: 'margin:0;font-size:1.15rem;' }, t(lang, 'home.quickDemoTitle')),
        el('span', { className: 'badge badge-demo' }, t(lang, 'app.demoBadge')),
      ),
      el('p', { style: 'margin:0.35rem 0 0;font-size:0.92rem;color:var(--muted);' }, t(lang, 'home.quickDemoDesc')),
      el(
        'div',
        { className: 'demo-strip' },
        el(
          'div',
          { className: 'demo-item' },
          el('div', { className: 'demo-item-title' }, t(lang, 'home.demo1Title')),
          el('div', { className: 'demo-item-meta' }, t(lang, 'home.demo1Meta')),
          el(
            'div',
            { className: 'demo-actions' },
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-dark btn-sm',
                onClick: () => this.startDemo('demo-tofu', false),
              },
              t(lang, 'home.playDemo'),
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm',
                onClick: () => this.startDemo('demo-tofu', true),
              },
              t(lang, 'home.jumpVerdict'),
            ),
          ),
        ),
        el(
          'div',
          { className: 'demo-item' },
          el('div', { className: 'demo-item-title' }, t(lang, 'home.demo2Title')),
          el('div', { className: 'demo-item-meta' }, t(lang, 'home.demo2Meta')),
          el(
            'div',
            { className: 'demo-actions' },
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-dark btn-sm',
                onClick: () => this.startDemo('demo-aliens', false),
              },
              t(lang, 'home.playDemo'),
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm',
                onClick: () => this.startDemo('demo-aliens', true),
              },
              t(lang, 'home.jumpVerdict'),
            ),
          ),
        ),
      ),
    );
    container.appendChild(demos);

    // Setup grid (Left: debate configuration, Right: quick BYOK summary)
    const grid = el('div', { className: 'setup-grid' });
    grid.appendChild(this.renderSetupCard());
    if (this.modal !== 'settings') {
      grid.appendChild(this.renderByokCard(true));
    }
    container.appendChild(grid);

    return container;
  }

  private renderSetupCard(): HTMLElement {
    const lang = this.uiLang;
    const card = el('section', { className: 'card' });
    card.appendChild(el('h2', { style: 'margin:0 0 1rem;font-size:1.25rem;' }, t(lang, 'setup.heading')));

    if (this.setupNotice) {
      card.appendChild(el('div', { className: 'notice notice-warn', style: 'margin-bottom:1rem;' }, this.setupNotice));
    }

    // Mode selection
    card.appendChild(
      el(
        'div',
        { className: 'field-group' },
        el('span', { className: 'field-label' }, t(lang, 'setup.modeLabel')),
        el(
          'div',
          { className: 'segmented-row' },
          el(
            'button',
            {
              type: 'button',
              className: `choice-card ${this.setupMode === 'ai' ? 'active' : ''}`,
              onClick: () => {
                this.setupMode = 'ai';
                this.applyDefaultNames();
                this.render();
              },
            },
            el('strong', null, t(lang, 'setup.modeAi')),
            el('span', { style: 'font-size:0.84rem;color:var(--muted);' }, t(lang, 'setup.modeAiDesc')),
          ),
          el(
            'button',
            {
              type: 'button',
              className: `choice-card ${this.setupMode === 'friend' ? 'active-con' : ''}`,
              onClick: () => {
                this.setupMode = 'friend';
                this.applyDefaultNames();
                this.render();
              },
            },
            el('strong', null, t(lang, 'setup.modeFriend')),
            el('span', { style: 'font-size:0.84rem;color:var(--muted);' }, t(lang, 'setup.modeFriendDesc')),
          ),
        ),
      ),
    );

    // Topic picker
    const topicGroup = el('div', { className: 'field-group' });
    topicGroup.appendChild(el('span', { className: 'field-label' }, t(lang, 'setup.topicLabel')));
    const topicGrid = el('div', { className: 'topic-grid' });
    for (const topic of BUILTIN_TOPICS) {
      const isSelected = !this.useCustomTopic && this.selectedTopicId === topic.id;
      topicGrid.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: `topic-pill ${isSelected ? 'active' : ''}`,
            'aria-pressed': String(isSelected),
            onClick: () => {
              this.useCustomTopic = false;
              this.selectedTopicId = topic.id;
              this.render();
            },
          },
          topic.title[lang],
        ),
      );
    }
    topicGrid.append(
      el(
        'button',
        {
          type: 'button',
          className: `topic-pill ${this.useCustomTopic ? 'active' : ''}`,
          'aria-pressed': String(this.useCustomTopic),
          onClick: () => {
            this.useCustomTopic = true;
            this.render();
          },
        },
        `+ ${t(lang, 'setup.customTopicToggle')}`,
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'topic-pill',
          onClick: () => {
            const candidates = this.useCustomTopic
              ? BUILTIN_TOPICS
              : BUILTIN_TOPICS.filter((topic) => topic.id !== this.selectedTopicId);
            const topic = candidates[Math.floor(Math.random() * candidates.length)]!;
            this.useCustomTopic = false;
            this.selectedTopicId = topic.id;
            this.render();
            this.root.querySelector<HTMLButtonElement>('.topic-grid [aria-pressed="true"]')?.focus();
          },
        },
        t(lang, 'setup.randomTopic'),
      ),
    );
    topicGroup.appendChild(topicGrid);

    if (this.useCustomTopic) {
      const customWrap = el('div', {
        className: 'notice notice-info',
        style: 'margin-top:0.65rem;display:flex;flex-direction:column;gap:0.55rem;',
      });
      const customInput = el('input', {
        id: 'custom-topic-input',
        type: 'text',
        className: 'text-input',
        placeholder: t(lang, 'setup.customTopicPlaceholder'),
        value: this.customTopicText,
        onInput: (ev: Event) => {
          this.customTopicText = (ev.target as HTMLInputElement).value;
          const warnBox = document.getElementById('custom-topic-warning');
          if (warnBox) {
            const screen = screenCustomTopic(this.customTopicText);
            warnBox.style.display = screen.flagged ? 'block' : 'none';
            if (screen.flagged) {
              warnBox.textContent = t(lang, 'setup.customWarning', {
                matched: screen.matched.join(', '),
              });
            }
          }
        },
      });
      customWrap.appendChild(customInput);

      const stanceRow = el(
        'div',
        { className: 'two-col' },
        el('input', {
          type: 'text',
          className: 'text-input',
          'aria-label': t(lang, 'setup.customProPlaceholder'),
          placeholder: t(lang, 'setup.customProPlaceholder'),
          value: this.customProText,
          onInput: (ev: Event) => {
            this.customProText = (ev.target as HTMLInputElement).value;
          },
        }),
        el('input', {
          type: 'text',
          className: 'text-input',
          'aria-label': t(lang, 'setup.customConPlaceholder'),
          placeholder: t(lang, 'setup.customConPlaceholder'),
          value: this.customConText,
          onInput: (ev: Event) => {
            this.customConText = (ev.target as HTMLInputElement).value;
          },
        }),
      );
      customWrap.appendChild(stanceRow);

      const screen = screenCustomTopic(this.customTopicText);
      const warnDiv = el(
        'div',
        {
          id: 'custom-topic-warning',
          className: 'notice notice-warn',
          style: `display:${screen.flagged ? 'block' : 'none'};`,
        },
        screen.flagged
          ? t(lang, 'setup.customWarning', { matched: screen.matched.join(', ') })
          : '',
      );
      customWrap.appendChild(warnDiv);
      customWrap.appendChild(
        el('div', { style: 'font-size:0.82rem;color:var(--muted);' }, t(lang, 'setup.customReminder')),
      );
      topicGroup.appendChild(customWrap);
    }
    card.appendChild(topicGroup);

    // Side choice for vs AI
    if (this.setupMode === 'ai') {
      card.appendChild(
        el(
          'div',
          { className: 'field-group' },
          el('span', { className: 'field-label' }, t(lang, 'setup.sideLabel')),
          el(
            'div',
            { className: 'segmented-row' },
            el(
              'button',
              {
                type: 'button',
                className: `choice-card ${this.humanSide === 'pro' ? 'active' : ''}`,
                onClick: () => {
                  this.humanSide = 'pro';
                  this.applyDefaultNames();
                  this.render();
                },
              },
              el('strong', null, t(lang, 'setup.proSide')),
            ),
            el(
              'button',
              {
                type: 'button',
                className: `choice-card ${this.humanSide === 'con' ? 'active-con' : ''}`,
                onClick: () => {
                  this.humanSide = 'con';
                  this.applyDefaultNames();
                  this.render();
                },
              },
              el('strong', null, t(lang, 'setup.conSide')),
            ),
          ),
        ),
      );
    }

    // Names
    card.appendChild(
      el(
        'div',
        { className: 'two-col field-group' },
        el(
          'div',
          null,
          el('label', { className: 'field-label', for: 'pro-name-input' }, t(lang, 'setup.proNameLabel')),
          el('input', {
            id: 'pro-name-input',
            type: 'text',
            className: 'text-input',
            value: this.proNameInput,
            onInput: (ev: Event) => {
              this.proNameInput = (ev.target as HTMLInputElement).value;
            },
          }),
        ),
        el(
          'div',
          null,
          el('label', { className: 'field-label', for: 'con-name-input' }, t(lang, 'setup.conNameLabel')),
          el('input', {
            id: 'con-name-input',
            type: 'text',
            className: 'text-input',
            value: this.conNameInput,
            onInput: (ev: Event) => {
              this.conNameInput = (ev.target as HTMLInputElement).value;
            },
          }),
        ),
      ),
    );

    // Rounds, debate language, timer
    card.appendChild(
      el(
        'div',
        { className: 'two-col field-group' },
        el(
          'div',
          null,
          el('label', { className: 'field-label', for: 'rounds-select' }, t(lang, 'setup.roundsLabel')),
          el(
            'select',
            {
              id: 'rounds-select',
              className: 'select-input',
              onChange: (ev: Event) => {
                this.settings = {
                  ...this.settings,
                  rounds: Number((ev.target as HTMLSelectElement).value),
                };
                saveSettings(this.settings);
              },
            },
            ...[2, 3, 4, 5].map((n) =>
              el(
                'option',
                { value: String(n), selected: this.settings.rounds === n },
                t(lang, 'setup.roundOption', { n }),
              ),
            ),
          ),
        ),
        el(
          'div',
          null,
          el('label', { className: 'field-label', for: 'debate-lang-select' }, t(lang, 'setup.debateLangLabel')),
          el(
            'select',
            {
              id: 'debate-lang-select',
              className: 'select-input',
              onChange: (ev: Event) => {
                this.settings = {
                  ...this.settings,
                  debateLang: (ev.target as HTMLSelectElement).value as Lang,
                };
                saveSettings(this.settings);
                this.applyDefaultNames();
                this.render();
              },
            },
            el('option', { value: 'zh-Hans', selected: this.settings.debateLang === 'zh-Hans' }, t(lang, 'app.langZh')),
            el('option', { value: 'en', selected: this.settings.debateLang === 'en' }, t(lang, 'app.langEn')),
          ),
        ),
      ),
    );

    card.appendChild(
      el(
        'div',
        { className: 'two-col field-group', style: 'align-items:center;' },
        el(
          'label',
          { className: 'checkbox-row' },
          el('input', {
            type: 'checkbox',
            checked: this.settings.useCharLimit,
            onChange: (ev: Event) => {
              this.settings = {
                ...this.settings,
                useCharLimit: (ev.target as HTMLInputElement).checked,
              };
              saveSettings(this.settings);
            },
          }),
          el('span', null, t(lang, 'setup.charLimitLabel')),
        ),
        el(
          'div',
          null,
          el('label', { className: 'field-label', for: 'timer-select' }, t(lang, 'setup.timerLabel')),
          el(
            'select',
            {
              id: 'timer-select',
              className: 'select-input',
              onChange: (ev: Event) => {
                this.settings = {
                  ...this.settings,
                  turnTimerSec: Number((ev.target as HTMLSelectElement).value),
                };
                saveSettings(this.settings);
              },
            },
            el('option', { value: '0', selected: this.settings.turnTimerSec === 0 }, t(lang, 'setup.timerOff')),
            ...[60, 90, 120].map((s) =>
              el(
                'option',
                { value: String(s), selected: this.settings.turnTimerSec === s },
                t(lang, 'setup.timerSec', { s }),
              ),
            ),
          ),
        ),
      ),
    );

    card.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          style: 'width:100%;font-size:1.05rem;padding:0.75rem;',
          onClick: () => this.handleStartMatch(),
        },
        t(lang, 'setup.startBtn'),
      ),
    );

    return card;
  }

  private renderByokCard(compact: boolean): HTMLElement {
    const lang = this.uiLang;
    const card = el('section', { className: compact ? 'card' : '' });
    const target = this.settings.debaterTarget;
    const cfg = PROVIDER_CONFIGS[target.provider];
    const idPrefix = compact ? 'panel' : 'modal';

    card.appendChild(
      el(
        'div',
        { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.85rem;' },
        el('h2', { style: 'margin:0;font-size:1.15rem;' }, t(lang, 'byok.heading')),
        el('span', { className: 'badge' }, t(lang, 'byok.privacyBadge')),
      ),
    );

    // Provider selector
    card.appendChild(
      el(
        'div',
        { className: 'field-group' },
        el('label', { className: 'field-label', for: `${idPrefix}-provider` }, t(lang, 'byok.providerLabel')),
        el(
          'select',
          {
            id: `${idPrefix}-provider`,
            className: 'select-input',
            onChange: (ev: Event) => {
              const p = (ev.target as HTMLSelectElement).value as ProviderId;
              const nextCfg = PROVIDER_CONFIGS[p];
              this.settings = {
                ...this.settings,
                debaterTarget: {
                  provider: p,
                  model: nextCfg.defaultModel,
                  baseUrl: nextCfg.defaultBaseUrl,
                },
              };
              saveSettings(this.settings);
              this.render();
            },
          },
          ...PROVIDER_LIST.map((p) =>
            el('option', { value: p.id, selected: target.provider === p.id }, p.label),
          ),
        ),
      ),
    );

    if (cfg.allowsCustomBaseUrl) {
      card.appendChild(
        el(
          'div',
          { className: 'field-group' },
          el('label', { className: 'field-label', for: `${idPrefix}-baseurl` }, t(lang, 'byok.baseUrlLabel')),
          el('input', {
            id: `${idPrefix}-baseurl`,
            type: 'url',
            className: 'text-input',
            value: target.baseUrl ?? cfg.defaultBaseUrl,
            onInput: (ev: Event) => {
              this.settings = {
                ...this.settings,
                debaterTarget: {
                  ...this.settings.debaterTarget,
                  baseUrl: (ev.target as HTMLInputElement).value,
                },
              };
              saveSettings(this.settings);
            },
          }),
        ),
      );
    }

    // Model input with datalist
    const datalistId = `${idPrefix}-models-list`;
    card.appendChild(
      el(
        'div',
        { className: 'field-group' },
        el('label', { className: 'field-label', for: `${idPrefix}-model` }, t(lang, 'byok.modelLabel')),
        el('input', {
          id: `${idPrefix}-model`,
          type: 'text',
          className: 'text-input',
          list: datalistId,
          value: target.model,
          onInput: (ev: Event) => {
            this.settings = {
              ...this.settings,
              debaterTarget: {
                ...this.settings.debaterTarget,
                model: (ev.target as HTMLInputElement).value,
              },
            };
            saveSettings(this.settings);
          },
        }),
        el(
          'datalist',
          { id: datalistId },
          ...cfg.suggestedModels.map((m) => el('option', { value: m })),
        ),
      ),
    );

    // API Key
    card.appendChild(
      el(
        'div',
        { className: 'field-group' },
        el('label', { className: 'field-label', for: `${idPrefix}-apikey` }, t(lang, 'byok.apiKeyLabel')),
        el(
          'div',
          { style: 'display:flex;gap:0.4rem;' },
          el('input', {
            id: `${idPrefix}-apikey`,
            type: this.showKeyPlain ? 'text' : 'password',
            className: 'text-input',
            autocomplete: 'off',
            placeholder: t(lang, 'byok.apiKeyPlaceholder'),
            value: this.keys.primaryKey,
            onInput: (ev: Event) => {
              this.keys = {
                ...this.keys,
                primaryKey: (ev.target as HTMLInputElement).value,
              };
              saveApiKeys(this.keys, this.settings.rememberKey);
              this.keySource = this.keys.primaryKey.trim()
                ? this.settings.rememberKey
                  ? 'local'
                  : 'session'
                : 'none';
              const statusEl = document.getElementById(`${idPrefix}-key-status`);
              if (statusEl) {
                statusEl.textContent = this.getKeyStatusText();
              }
            },
          }),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm',
              onClick: () => {
                this.showKeyPlain = !this.showKeyPlain;
                this.render();
              },
            },
            this.showKeyPlain ? '•••' : 'ABC',
          ),
        ),
        el(
          'div',
          {
            id: `${idPrefix}-key-status`,
            style: 'font-size:0.82rem;color:var(--muted);margin-top:0.2rem;',
          },
          this.getKeyStatusText(),
        ),
      ),
    );

    // Remember key + Forget key
    card.appendChild(
      el(
        'div',
        { className: 'field-group' },
        el(
          'label',
          { className: 'checkbox-row' },
          el('input', {
            type: 'checkbox',
            checked: this.settings.rememberKey,
            onChange: (ev: Event) => {
              const remember = (ev.target as HTMLInputElement).checked;
              this.settings = { ...this.settings, rememberKey: remember };
              saveSettings(this.settings);
              saveApiKeys(this.keys, remember);
              this.keySource = this.keys.primaryKey.trim()
                ? remember
                  ? 'local'
                  : 'session'
                : 'none';
              this.render();
            },
          }),
          el('span', null, t(lang, 'byok.rememberKey')),
        ),
        el(
          'div',
          { style: 'display:flex;align-items:center;gap:0.65rem;margin-top:0.5rem;' },
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm',
              onClick: () => {
                forgetApiKeys();
                this.settings = { ...this.settings, rememberKey: false };
                saveSettings(this.settings);
                this.keys = { primaryKey: '', judgeKey: '' };
                this.showKeyPlain = false;
                this.keySource = 'none';
                this.keyStatusFeedback = t(lang, 'byok.keyCleared');
                this.render();
              },
            },
            t(lang, 'byok.forgetKey'),
          ),
          this.keyStatusFeedback
            ? el('span', { style: 'font-size:0.82rem;color:var(--con);font-weight:700;' }, this.keyStatusFeedback)
            : null,
        ),
      ),
    );

    // CORS note
    card.appendChild(
      el('div', { className: 'notice notice-info', style: 'font-size:0.84rem;margin-bottom:0.85rem;' }, t(lang, cfg.corsNoteKey as TranslationKey)),
    );

    // Separate judge toggle
    card.appendChild(
      el(
        'div',
        { className: 'field-group', style: 'margin-bottom:0;' },
        el(
          'label',
          { className: 'checkbox-row' },
          el('input', {
            type: 'checkbox',
            checked: this.settings.useSeparateJudge,
            onChange: (ev: Event) => {
              this.settings = {
                ...this.settings,
                useSeparateJudge: (ev.target as HTMLInputElement).checked,
              };
              saveSettings(this.settings);
              this.render();
            },
          }),
          el('span', { style: 'font-weight:700;' }, t(lang, 'byok.advancedJudge')),
        ),
      ),
    );

    if (this.settings.useSeparateJudge) {
      const jTarget = this.settings.judgeTarget;
      const jCfg = PROVIDER_CONFIGS[jTarget.provider];
      const judgeBox = el('div', {
        style: 'margin-top:0.75rem;padding-top:0.75rem;border-top:1px dashed var(--rule);',
      });
      judgeBox.appendChild(
        el(
          'div',
          { className: 'field-group' },
          el('label', { className: 'field-label', for: `${idPrefix}-j-provider` }, t(lang, 'byok.judgeProviderLabel')),
          el(
            'select',
            {
              id: `${idPrefix}-j-provider`,
              className: 'select-input',
              onChange: (ev: Event) => {
                const p = (ev.target as HTMLSelectElement).value as ProviderId;
                const nextCfg = PROVIDER_CONFIGS[p];
                this.settings = {
                  ...this.settings,
                  judgeTarget: {
                    provider: p,
                    model: nextCfg.defaultModel,
                    baseUrl: nextCfg.defaultBaseUrl,
                  },
                };
                saveSettings(this.settings);
                this.render();
              },
            },
            ...PROVIDER_LIST.map((p) =>
              el('option', { value: p.id, selected: jTarget.provider === p.id }, p.label),
            ),
          ),
        ),
      );
      if (jCfg.allowsCustomBaseUrl) {
        judgeBox.appendChild(
          el(
            'div',
            { className: 'field-group' },
            el('label', { className: 'field-label', for: `${idPrefix}-j-url` }, t(lang, 'byok.judgeBaseUrlLabel')),
            el('input', {
              id: `${idPrefix}-j-url`,
              type: 'url',
              className: 'text-input',
              value: jTarget.baseUrl ?? jCfg.defaultBaseUrl,
              onInput: (ev: Event) => {
                this.settings = {
                  ...this.settings,
                  judgeTarget: {
                    ...this.settings.judgeTarget,
                    baseUrl: (ev.target as HTMLInputElement).value,
                  },
                };
                saveSettings(this.settings);
              },
            }),
          ),
        );
      }
      judgeBox.appendChild(
        el(
          'div',
          { className: 'field-group' },
          el('label', { className: 'field-label', for: `${idPrefix}-j-model` }, t(lang, 'byok.judgeModelLabel')),
          el('input', {
            id: `${idPrefix}-j-model`,
            type: 'text',
            className: 'text-input',
            value: jTarget.model,
            onInput: (ev: Event) => {
              this.settings = {
                ...this.settings,
                judgeTarget: {
                  ...this.settings.judgeTarget,
                  model: (ev.target as HTMLInputElement).value,
                },
              };
              saveSettings(this.settings);
            },
          }),
        ),
      );
      judgeBox.appendChild(
        el(
          'div',
          { className: 'field-group', style: 'margin-bottom:0;' },
          el('label', { className: 'field-label', for: `${idPrefix}-j-key` }, t(lang, 'byok.judgeApiKeyLabel')),
          el('input', {
            id: `${idPrefix}-j-key`,
            type: this.showKeyPlain ? 'text' : 'password',
            className: 'text-input',
            value: this.keys.judgeKey,
            onInput: (ev: Event) => {
              this.keys = {
                ...this.keys,
                judgeKey: (ev.target as HTMLInputElement).value,
              };
              saveApiKeys(this.keys, this.settings.rememberKey);
            },
          }),
        ),
      );
      card.appendChild(judgeBox);
    }

    return card;
  }

  private getKeyStatusText(): string {
    const lang = this.uiLang;
    if (!this.keys.primaryKey.trim()) return t(lang, 'byok.keyMissing');
    return this.keySource === 'local'
      ? t(lang, 'byok.keyStoredLocal')
      : t(lang, 'byok.keyStoredSession');
  }

  private renderArenaScreen(): HTMLElement {
    const match = this.match!;
    const lang = this.uiLang;
    const dLang = match.config.debateLang;
    const stack = el('div', { className: 'arena-stack' });

    const { round, phase, side } = getTurnInfo(
      Math.min(match.currentTurnIndex, match.config.rounds * 2 - 1),
      match.config.rounds,
    );

    // Scoreboard header
    const scoreboard = el(
      'section',
      { className: 'scoreboard-bar' },
      el(
        'div',
        { className: `side-plate pro ${match.stage !== 'judging' && side === 'pro' ? 'active-turn' : ''}` },
        el('strong', null, match.config.proName),
        el('span', { style: 'font-size:0.85rem;color:var(--muted);' }, match.config.topic.proLabel[dLang]),
      ),
      el(
        'div',
        { className: 'round-center' },
        match.config.isDemo ? el('span', { className: 'badge badge-demo', style: 'margin-bottom:0.3rem;' }, t(lang, 'app.demoBadge')) : null,
        el('div', { style: 'font-size:0.9rem;color:var(--muted);' }, match.config.topic.title[dLang]),
        el(
          'div',
          { style: 'font-size:1rem;' },
          match.stage === 'judging'
            ? t(lang, 'match.judging')
            : t(lang, 'match.roundInfo', {
                round,
                total: match.config.rounds,
                phase: t(lang, `match.phase.${phase}` as TranslationKey),
              }),
        ),
      ),
      el(
        'div',
        { className: `side-plate con ${match.stage !== 'judging' && side === 'con' ? 'active-turn' : ''}` },
        el('strong', null, match.config.conName),
        el('span', { style: 'font-size:0.85rem;color:var(--muted);' }, match.config.topic.conLabel[dLang]),
      ),
    );
    stack.appendChild(scoreboard);

    // Transcript panel (always above input on desktop and mobile)
    const transcriptCard = el('section', { className: 'card' });
    transcriptCard.appendChild(
      el('h2', { style: 'margin:0 0 0.75rem;font-size:1.05rem;' }, t(lang, 'match.transcriptTitle')),
    );
    if (match.speeches.length === 0) {
      transcriptCard.appendChild(
        el('p', { style: 'margin:0;color:var(--muted);' }, t(lang, 'match.emptyTranscript')),
      );
    } else {
      const list = el('div', { className: 'transcript-list', 'aria-live': 'polite' });
      for (const s of match.speeches) {
        list.appendChild(
          el(
            'article',
            { className: `speech-bubble ${s.side}` },
            el(
              'div',
              { className: 'speech-meta' },
              el(
                'span',
                null,
                el('span', { className: `badge badge-${s.side}`, style: 'margin-right:0.45rem;' }, s.side === 'pro' ? t(lang, 'setup.proSide') : t(lang, 'setup.conSide')),
                el('strong', null, s.speakerName),
              ),
              el(
                'span',
                null,
                t(lang, 'match.roundInfo', {
                  round: s.round,
                  total: match.config.rounds,
                  phase: t(lang, `match.phase.${s.phase}` as TranslationKey),
                }),
              ),
            ),
            el('p', { className: 'speech-body' }, s.text),
          ),
        );
      }
      transcriptCard.appendChild(list);
    }
    stack.appendChild(transcriptCard);

    // Demo controls OR live stage panel
    if (match.config.isDemo) {
      stack.appendChild(
        el(
          'section',
          { className: 'card card-cream' },
          el('p', { style: 'margin:0 0 0.75rem;font-weight:600;' }, t(lang, 'match.demoReplayHint')),
          el(
            'div',
            { className: 'demo-actions' },
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-primary',
                onClick: () => this.advanceDemoStep(),
              },
              t(lang, 'match.demoNextStep'),
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary',
                onClick: () => this.finishDemoVerdict(),
              },
              t(lang, 'match.demoShowVerdict'),
            ),
          ),
        ),
      );
      return stack;
    }

    const activePanel = el('section', { className: 'card' });

    if (this.matchError) {
      activePanel.appendChild(
        el('div', { className: 'notice notice-err', style: 'margin-bottom:0.85rem;', role: 'alert' }, this.matchError),
      );
    }

    if (match.stage === 'pass_device') {
      const nextName = getSpeakerName(match.config, side);
      const sideLabel = side === 'pro' ? t(lang, 'setup.proSide') : t(lang, 'setup.conSide');
      activePanel.appendChild(
        el(
          'div',
          { className: 'pass-device-box' },
          el('h3', { style: 'margin:0;' }, t(lang, 'match.passDeviceTitle', { name: nextName, side: sideLabel })),
          el('p', { style: 'margin:0;max-width:460px;color:var(--muted);' }, t(lang, 'match.passDeviceDesc', { name: nextName })),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              onClick: () => {
                this.match = confirmPassDevice(match);
                this.render();
                this.startTurnTimerIfNeeded();
              },
            },
            t(lang, 'match.passDeviceReady'),
          ),
        ),
      );
    } else if (match.stage === 'input') {
      const speaker = getSpeakerName(match.config, side);
      const sideLabel = side === 'pro' ? t(lang, 'setup.proSide') : t(lang, 'setup.conSide');
      const limit = match.config.charLimit;
      const used = countChars(this.draftText.trim());
      const diff = limit > 0 ? limit - used : 0;

      const headerRow = el(
        'div',
        { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.5rem;' },
        el(
          'label',
          { className: 'field-label', for: 'speech-textarea' },
          t(lang, 'match.yourTurn', { name: speaker, side: sideLabel }),
        ),
        match.config.turnTimerSec > 0
          ? el(
              'span',
              { id: 'turn-timer-badge', className: 'badge mono-stat' },
              this.timerRemaining > 0
                ? t(lang, 'match.timerLeft', { s: this.timerRemaining })
                : t(lang, 'match.timerExpired'),
            )
          : null,
      );
      activePanel.appendChild(headerRow);

      const textarea = el('textarea', {
        id: 'speech-textarea',
        className: 'textarea-input',
        placeholder: t(lang, 'match.inputPlaceholder'),
        value: this.draftText,
        onInput: (ev: Event) => {
          this.draftText = (ev.target as HTMLTextAreaElement).value;
          const counter = document.getElementById('char-counter-stat');
          if (counter && limit > 0) {
            const count = countChars(this.draftText.trim());
            const left = limit - count;
            counter.textContent =
              left >= 0
                ? t(lang, 'match.charsLeft', { n: left })
                : t(lang, 'match.charsOver', { n: Math.abs(left) });
            counter.style.color = left < 0 ? 'var(--stamp)' : 'var(--muted)';
          }
        },
        onKeyDown: (ev: KeyboardEvent) => {
          if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
            ev.preventDefault();
            this.handleHumanSubmit();
          }
        },
      });
      activePanel.appendChild(textarea);

      const toolbar = el('div', { className: 'input-toolbar' });
      const leftTools = el('div', { style: 'display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;' });

      if (limit > 0) {
        leftTools.appendChild(
          el(
            'span',
            {
              id: 'char-counter-stat',
              className: 'mono-stat',
              style: `color:${diff < 0 ? 'var(--stamp)' : 'var(--muted)'};`,
            },
            diff >= 0
              ? t(lang, 'match.charsLeft', { n: diff })
              : t(lang, 'match.charsOver', { n: Math.abs(diff) }),
          ),
        );
      }

      if (isSpeechDictationSupported()) {
        leftTools.appendChild(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm',
              onClick: () => {
                if (this.dictation.isListening) {
                  this.dictation.stop();
                  this.render();
                } else {
                  this.dictation.start(
                    match.config.debateLang,
                    (chunk) => {
                      this.draftText = this.draftText
                        ? `${this.draftText} ${chunk}`
                        : chunk;
                      this.render();
                    },
                    () => this.render(),
                  );
                  this.render();
                }
              },
            },
            this.dictation.isListening
              ? t(lang, 'match.dictateStop')
              : t(lang, 'match.dictateStart'),
          ),
        );
      }

      const rightTools = el('div', { style: 'display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;' });
      const endEnabled = canEndEarly(match);
      rightTools.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-sm',
            disabled: !endEnabled,
            title: endEnabled ? '' : t(lang, 'match.endEarlyHint'),
            onClick: () => this.handleEndEarly(),
          },
          t(lang, 'match.endEarly'),
        ),
      );
      rightTools.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => this.handleHumanSubmit(),
          },
          t(lang, 'match.submitTurn'),
        ),
      );

      toolbar.appendChild(leftTools);
      toolbar.appendChild(rightTools);
      activePanel.appendChild(toolbar);
    } else if (match.stage === 'ai_thinking') {
      activePanel.appendChild(
        el(
          'div',
          { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;' },
          el(
            'div',
            { style: 'display:flex;align-items:center;gap:0.6rem;' },
            el('span', { className: 'pulse-dot', 'aria-hidden': 'true' }),
            el('strong', null, t(lang, 'match.aiThinking')),
          ),
          this.matchError || isAiTurn(match.config, side)
            ? el(
                'div',
                { style: 'display:flex;gap:0.5rem;' },
                canEndEarly(match)
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-sm',
                        onClick: () => this.handleEndEarly(),
                      },
                      t(lang, 'match.endEarly'),
                    )
                  : null,
                this.matchError
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-primary btn-sm',
                        onClick: () => void this.runAiDebaterTurn(),
                      },
                      t(lang, 'match.retryAiTurn'),
                    )
                  : null,
              )
            : null,
        ),
      );
    } else if (match.stage === 'judging') {
      activePanel.appendChild(
        el(
          'div',
          { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;' },
          el(
            'div',
            { style: 'display:flex;align-items:center;gap:0.6rem;' },
            el('span', { className: 'pulse-dot', 'aria-hidden': 'true' }),
            el(
              'strong',
              null,
              this.judgeStage === 'repairing'
                ? t(lang, 'match.repairing')
                : t(lang, 'match.judging'),
            ),
          ),
          this.matchError
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => void this.runJudgePhase(),
                },
                t(lang, 'match.retryJudge'),
              )
            : null,
        ),
      );
    }

    stack.appendChild(activePanel);
    return stack;
  }

  private renderVerdictScreen(): HTMLElement {
    const match = this.match!;
    const verdict = this.verdict!;
    const lang = this.uiLang;
    const dLang = match.config.debateLang;
    const stack = el('div', { className: 'arena-stack' });

    const winnerLabel =
      verdict.winner === 'pro'
        ? `${t(lang, 'verdict.winnerPro')} · ${match.config.proName}`
        : verdict.winner === 'con'
          ? `${t(lang, 'verdict.winnerCon')} · ${match.config.conName}`
          : t(lang, 'verdict.winnerDraw');

    const topBanner = el(
      'section',
      { className: 'card hero-banner' },
      el(
        'div',
        { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;' },
        el('span', { className: 'badge' }, `《${t(lang, 'verdict.title')}》`),
        match.config.isDemo ? el('span', { className: 'badge badge-demo' }, t(lang, 'app.demoBadge')) : null,
      ),
      el('h1', null, winnerLabel),
      el('p', { style: 'font-weight:700;color:var(--ink);' }, `“${stripEnclosingQuotes(verdict.verdictLine)}”`),
      el(
        'div',
        { style: 'display:flex;gap:1rem;flex-wrap:wrap;font-family:var(--font-mono);font-weight:800;' },
        el('span', { style: 'color:var(--pro);' }, `${match.config.proName}: ${verdict.totals.pro}/${verdict.totals.maxPerSide}`),
        el('span', { style: 'color:var(--con);' }, `${match.config.conName}: ${verdict.totals.con}/${verdict.totals.maxPerSide}`),
        el('span', null, `${t(lang, 'verdict.verdictIndex')}: ${verdict.verdictIndex}/100`),
      ),
      verdict.winnerAdjusted
        ? el('div', { className: 'notice notice-warn', style: 'margin-top:0.4rem;' }, t(lang, 'verdict.adjustedNote'))
        : null,
      verdict.repaired
        ? el('div', { className: 'notice notice-info', style: 'margin-top:0.4rem;' }, t(lang, 'verdict.repairedNote'))
        : null,
    );
    stack.appendChild(topBanner);

    const grid = el('div', { className: 'verdict-grid' });

    // Left: Five-axis scoreboard bars, highlights, weak spots
    const detailsCard = el('section', { className: 'card' });
    detailsCard.appendChild(
      el('h2', { style: 'margin:0 0 0.85rem;font-size:1.15rem;' }, match.config.topic.title[dLang]),
    );

    for (const key of CRITERIA_KEYS) {
      const pVal = verdict.scores.pro[key];
      const cVal = verdict.scores.con[key];
      detailsCard.appendChild(
        el(
          'div',
          { className: 'score-bar-row' },
          el(
            'div',
            { className: 'score-bar-header' },
            el('span', { style: 'color:var(--pro);' }, String(pVal)),
            el('span', null, t(lang, `criteria.${key}`)),
            el('span', { style: 'color:var(--con);' }, String(cVal)),
          ),
          el(
            'div',
            { className: 'score-bar-track' },
            el(
              'div',
              { className: 'bar-left-wrap' },
              el('div', { className: 'bar-fill-pro', style: `width:${pVal * 10}%;` }),
            ),
            el(
              'div',
              { className: 'bar-right-wrap' },
              el('div', { className: 'bar-fill-con', style: `width:${cVal * 10}%;` }),
            ),
          ),
        ),
      );
    }

    detailsCard.appendChild(el('h3', { style: 'margin:1.1rem 0 0.45rem;font-size:1rem;' }, t(lang, 'verdict.highlights')));
    detailsCard.appendChild(
      el(
        'div',
        { className: 'two-col' },
        el(
          'div',
          { className: 'speech-bubble pro' },
          el('strong', { style: 'color:var(--pro);font-size:0.85rem;' }, match.config.proName),
          el(
            'p',
            { style: 'margin:0.35rem 0 0;font-size:0.92rem;' },
            verdict.highlights.pro
              ? `「${stripEnclosingQuotes(verdict.highlights.pro)}」`
              : t(lang, 'verdict.noHighlight'),
          ),
        ),
        el(
          'div',
          { className: 'speech-bubble con' },
          el('strong', { style: 'color:var(--con);font-size:0.85rem;' }, match.config.conName),
          el(
            'p',
            { style: 'margin:0.35rem 0 0;font-size:0.92rem;' },
            verdict.highlights.con
              ? `「${stripEnclosingQuotes(verdict.highlights.con)}」`
              : t(lang, 'verdict.noHighlight'),
          ),
        ),
      ),
    );
    if (verdict.droppedHighlights.pro || verdict.droppedHighlights.con) {
      detailsCard.appendChild(
        el('p', { style: 'font-size:0.82rem;color:var(--muted);margin:0.4rem 0 0;' }, t(lang, 'verdict.droppedHighlight')),
      );
    }

    detailsCard.appendChild(el('h3', { style: 'margin:1.1rem 0 0.45rem;font-size:1rem;' }, t(lang, 'verdict.weakSpots')));
    detailsCard.appendChild(
      el(
        'div',
        { className: 'two-col' },
        el(
          'div',
          { className: 'notice notice-info' },
          el('strong', { style: 'color:var(--pro);font-size:0.85rem;display:block;' }, match.config.proName),
          verdict.weakSpots.pro,
        ),
        el(
          'div',
          { className: 'notice notice-info' },
          el('strong', { style: 'color:var(--con);font-size:0.85rem;display:block;' }, match.config.conName),
          verdict.weakSpots.con,
        ),
      ),
    );

    grid.appendChild(detailsCard);

    // Right: Canvas card preview & export controls
    const cardBox = el('section', { className: 'card' });
    cardBox.appendChild(
      el(
        'div',
        { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;' },
        el('span', { className: 'field-label' }, t(lang, 'verdict.cardFormatLabel')),
        el(
          'div',
          { style: 'display:flex;gap:0.4rem;' },
          el(
            'button',
            {
              type: 'button',
              className: `btn btn-sm ${this.cardFormat === 'portrait' ? 'btn-dark' : ''}`,
              onClick: () => {
                this.cardFormat = 'portrait';
                this.cardStatusMsg = '';
                this.render();
              },
            },
            t(lang, 'verdict.formatPortrait'),
          ),
          el(
            'button',
            {
              type: 'button',
              className: `btn btn-sm ${this.cardFormat === 'square' ? 'btn-dark' : ''}`,
              onClick: () => {
                this.cardFormat = 'square';
                this.cardStatusMsg = '';
                this.render();
              },
            },
            t(lang, 'verdict.formatSquare'),
          ),
        ),
      ),
    );

    const previewWrap = el(
      'div',
      { className: 'canvas-preview-wrap' },
      el('canvas', {
        id: 'verdict-canvas',
        className: 'verdict-canvas',
        'aria-label': t(lang, 'verdict.title'),
      }),
      el(
        'div',
        { style: 'display:flex;flex-wrap:wrap;gap:0.5rem;justify-content:center;' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => void this.handleDownloadPng(),
          },
          t(lang, 'verdict.downloadPng'),
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => void this.handleCopyPng(),
          },
          t(lang, 'verdict.copyPng'),
        ),
      ),
      this.cardStatusMsg
        ? el('div', { style: 'font-size:0.86rem;font-weight:700;color:var(--con);' }, this.cardStatusMsg)
        : null,
    );
    cardBox.appendChild(previewWrap);
    grid.appendChild(cardBox);

    stack.appendChild(grid);

    // Transcript toggle + Rematch
    const bottomBar = el('section', { className: 'card' });
    bottomBar.appendChild(
      el(
        'div',
        { style: 'display:flex;flex-wrap:wrap;gap:0.65rem;justify-content:space-between;align-items:center;' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => {
              this.showTranscriptOnVerdict = !this.showTranscriptOnVerdict;
              this.render();
            },
          },
          t(lang, 'verdict.transcriptToggle'),
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => this.resetToLobby(),
          },
          t(lang, 'verdict.rematch'),
        ),
      ),
    );

    if (this.showTranscriptOnVerdict) {
      const list = el('div', { className: 'transcript-list', style: 'margin-top:0.85rem;' });
      for (const s of match.speeches) {
        list.appendChild(
          el(
            'article',
            { className: `speech-bubble ${s.side}` },
            el(
              'div',
              { className: 'speech-meta' },
              el('strong', null, `${s.speakerName} (${s.side.toUpperCase()})`),
              el(
                'span',
                null,
                t(lang, 'match.roundInfo', {
                  round: s.round,
                  total: match.config.rounds,
                  phase: t(lang, `match.phase.${s.phase}` as TranslationKey),
                }),
              ),
            ),
            el('p', { className: 'speech-body' }, s.text),
          ),
        );
      }
      bottomBar.appendChild(list);
    }

    stack.appendChild(bottomBar);
    return stack;
  }

  private async handleDownloadPng(): Promise<void> {
    const canvas = document.getElementById('verdict-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const blob = await exportCanvasPngBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rebuttal-rally-verdict-${this.cardFormat}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  private async handleCopyPng(): Promise<void> {
    const canvas = document.getElementById('verdict-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === 'undefined'
    ) {
      this.cardStatusMsg = t(this.uiLang, 'verdict.copyUnsupported');
      this.render();
      return;
    }
    try {
      const blob = await exportCanvasPngBlob(canvas);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.cardStatusMsg = t(this.uiLang, 'verdict.copied');
    } catch {
      this.cardStatusMsg = t(this.uiLang, 'verdict.copyUnsupported');
    }
    this.render();
  }

  private renderSettingsModal(): HTMLElement {
    const lang = this.uiLang;
    return el(
      'div',
      {
        className: 'modal-backdrop',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t(lang, 'byok.heading'),
      },
      el(
        'div',
        { className: 'modal-panel' },
        this.renderByokCard(false),
        el(
          'div',
          { style: 'display:flex;justify-content:flex-end;margin-top:1rem;' },
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-dark',
              onClick: () => {
                this.modal = 'none';
                this.render();
              },
            },
            'OK',
          ),
        ),
      ),
    );
  }

  private renderHistoryModal(): HTMLElement {
    const lang = this.uiLang;
    const panel = el(
      'div',
      { className: 'modal-panel' },
      el(
        'div',
        { style: 'display:flex;align-items:center;justify-content:space-between;margin-bottom:0.85rem;' },
        el('h2', { style: 'margin:0;font-size:1.2rem;' }, t(lang, 'history.title')),
        this.history.length > 0
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm',
                onClick: () => {
                  clearMatchHistory();
                  this.history = [];
                  this.render();
                },
              },
              t(lang, 'history.clearAll'),
            )
          : null,
      ),
    );

    if (this.history.length === 0) {
      panel.appendChild(el('p', { style: 'color:var(--muted);' }, t(lang, 'history.empty')));
    } else {
      const list = el('div', { style: 'display:flex;flex-direction:column;gap:0.65rem;' });
      for (const rec of this.history) {
        const dLang = rec.config.debateLang;
        const dateStr = new Date(rec.createdAt).toLocaleString();
        list.appendChild(
          el(
            'div',
            { className: 'demo-item' },
            el('div', { className: 'demo-item-title' }, rec.config.topic.title[dLang]),
            el(
              'div',
              { className: 'demo-item-meta' },
              `${dateStr} · ${rec.config.proName} (${rec.verdict.totals.pro}) vs ${rec.config.conName} (${rec.verdict.totals.con})`,
            ),
            el(
              'div',
              { className: 'demo-actions' },
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary btn-sm',
                  onClick: () => {
                    this.match = {
                      id: rec.id,
                      config: rec.config,
                      stage: 'verdict',
                      speeches: rec.speeches,
                      currentTurnIndex: rec.speeches.length,
                      startedAt: rec.createdAt,
                      endedAt: rec.createdAt,
                    };
                    this.verdict = rec.verdict;
                    this.modal = 'none';
                    this.render();
                  },
                },
                t(lang, 'history.openVerdict'),
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-sm',
                  onClick: () => {
                    this.history = deleteMatchFromHistory(rec.id);
                    this.render();
                  },
                },
                t(lang, 'history.delete'),
              ),
            ),
          ),
        );
      }
      panel.appendChild(list);
    }

    panel.appendChild(
      el(
        'div',
        { style: 'display:flex;justify-content:flex-end;margin-top:1rem;' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-dark',
            onClick: () => {
              this.modal = 'none';
              this.render();
            },
          },
          'OK',
        ),
      ),
    );

    return el(
      'div',
      {
        className: 'modal-backdrop',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t(lang, 'history.title'),
      },
      panel,
    );
  }

  private renderPreviewModal(data: RequestPreviewData): HTMLElement {
    const lang = this.uiLang;
    return el(
      'div',
      {
        className: 'modal-backdrop',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t(lang, 'preview.title'),
      },
      el(
        'div',
        { className: 'modal-panel' },
        el('h2', { style: 'margin:0 0 0.4rem;font-size:1.2rem;' }, t(lang, 'preview.title')),
        el('p', { style: 'margin:0 0 0.65rem;color:var(--muted);font-size:0.92rem;' }, t(lang, 'preview.desc')),
        el(
          'div',
          { className: 'notice notice-info', style: 'margin-bottom:0.75rem;font-weight:700;' },
          t(lang, `preview.purpose.${data.purpose}` as TranslationKey),
        ),
        el('div', { className: 'field-label' }, t(lang, 'preview.endpoint')),
        el('pre', { className: 'code-block' }, `${data.method} ${data.url}`),
        el('div', { className: 'field-label', style: 'margin-top:0.6rem;' }, t(lang, 'preview.headers')),
        el('pre', { className: 'code-block' }, JSON.stringify(data.headers, null, 2)),
        el('div', { className: 'field-label', style: 'margin-top:0.6rem;' }, t(lang, 'preview.payload')),
        el('pre', { className: 'code-block' }, JSON.stringify(data.body, null, 2)),
        el(
          'div',
          { style: 'display:flex;justify-content:flex-end;gap:0.6rem;margin-top:1rem;' },
          el(
            'button',
            {
              type: 'button',
              className: 'btn',
              onClick: () => {
                const pending = this.pendingPreview;
                this.pendingPreview = null;
                this.modal = 'none';
                this.render();
                pending?.reject('preview_cancelled');
              },
            },
            t(lang, 'preview.cancel'),
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              onClick: () => {
                this.previewApprovedSession = true;
                const pending = this.pendingPreview;
                this.pendingPreview = null;
                this.modal = 'none';
                this.render();
                pending?.resolve();
              },
            },
            t(lang, 'preview.confirm'),
          ),
        ),
      ),
    );
  }

  private renderFooter(): HTMLElement {
    const lang = this.uiLang;
    return el(
      'footer',
      { className: 'footer' },
      el(
        'div',
        { className: 'footer-inner' },
        el('div', null, t(lang, 'disclaimer.text')),
        el(
          'div',
          null,
          'Rebuttal Rally · 歪理法庭 · MIT License · AI-assisted open-source project · Not affiliated with any commercial debate game.',
        ),
      ),
    );
  }
}

const mount = document.getElementById('app');
if (mount) {
  new RebuttalRallyApp(mount);
}
