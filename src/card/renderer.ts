import { SITE_URL } from '../config/providers';
import { t } from '../i18n';
import {
  CRITERIA_KEYS,
  type Lang,
  type MatchConfig,
  type NormalizedVerdict,
} from '../types';
import {
  type CardFormat,
  computeRadarVertices,
  getCardDimensions,
  layoutCardBody,
  scoresToRadarRatios,
  stripEnclosingQuotes,
  wrapTextGraphemeAware,
} from './layout';

const FONT_STACK =
  '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", system-ui, -apple-system, sans-serif';
const MONO_STACK =
  '"JetBrains Mono", "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace';

const COLORS = {
  paper: '#F7F2E7',
  paperDeep: '#EDE4D1',
  ink: '#1D1B18',
  muted: '#5E574D',
  rule: '#CFC3AD',
  pro: '#E04F33',
  proFill: 'rgba(224, 79, 51, 0.24)',
  con: '#0E7C7B',
  conFill: 'rgba(14, 124, 123, 0.24)',
  gold: '#C98A1C',
  stamp: '#B8332A',
};

function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal ledger lines
  ctx.strokeStyle = 'rgba(207, 195, 173, 0.26)';
  ctx.lineWidth = 1;
  for (let y = 40; y < height; y += 36) {
    ctx.beginPath();
    ctx.moveTo(28, y);
    ctx.lineTo(width - 28, y);
    ctx.stroke();
  }

  // Deterministic micro-speckle paper grain (no external images)
  ctx.fillStyle = 'rgba(29, 27, 24, 0.035)';
  let seed = 1337;
  for (let i = 0; i < 650; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const x = seed % width;
    seed = (seed * 16807) % 2147483647;
    const y = seed % height;
    ctx.fillRect(x, y, 2, 2);
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawVerdictStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  lang: Lang,
  winnerText: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.2);

  // Outer double ring
  ctx.strokeStyle = COLORS.stamp;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.stroke();

  // Horizontal stamp band
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(-74, -20, 148, 40);
  ctx.strokeStyle = COLORS.stamp;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-74, -20, 148, 40);

  ctx.fillStyle = COLORS.stamp;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText(lang === 'zh-Hans' ? '裁决已定' : 'VERDICT', 0, -34);

  ctx.font = `900 19px ${FONT_STACK}`;
  ctx.fillText(winnerText, 0, 1);

  ctx.font = `700 11px ${MONO_STACK}`;
  ctx.fillText('REBUTTAL RALLY', 0, 36);

  ctx.restore();
}

function drawRadarChart(
  ctx: CanvasRenderingContext2D,
  params: {
    cx: number;
    cy: number;
    radius: number;
    lang: Lang;
    verdict: NormalizedVerdict;
  },
): void {
  const { cx, cy, radius, lang, verdict } = params;

  // Concentric pentagon rings (2, 4, 6, 8, 10)
  for (let step = 1; step <= 5; step += 1) {
    const ratio = step / 5;
    const pts = computeRadarVertices(cx, cy, radius, [
      ratio,
      ratio,
      ratio,
      ratio,
      ratio,
    ]);
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = step === 5 ? COLORS.ink : COLORS.rule;
    ctx.lineWidth = step === 5 ? 2 : 1;
    ctx.stroke();
  }

  // Axis spokes + labels
  const outerPts = computeRadarVertices(cx, cy, radius, [1, 1, 1, 1, 1]);
  const labelPts = computeRadarVertices(cx, cy, radius + 28, [1, 1, 1, 1, 1]);

  ctx.strokeStyle = COLORS.rule;
  ctx.lineWidth = 1;
  outerPts.forEach((p) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  });

  // Pro polygon
  const proPts = computeRadarVertices(
    cx,
    cy,
    radius,
    scoresToRadarRatios(verdict.scores.pro),
  );
  ctx.beginPath();
  proPts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = COLORS.proFill;
  ctx.fill();
  ctx.strokeStyle = COLORS.pro;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Con polygon
  const conPts = computeRadarVertices(
    cx,
    cy,
    radius,
    scoresToRadarRatios(verdict.scores.con),
  );
  ctx.beginPath();
  conPts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = COLORS.conFill;
  ctx.fill();
  ctx.strokeStyle = COLORS.con;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Data dots
  for (const p of proPts) {
    ctx.fillStyle = COLORS.pro;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const p of conPts) {
    ctx.fillStyle = COLORS.con;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Labels with numeric breakdown
  ctx.textBaseline = 'middle';
  CRITERIA_KEYS.forEach((key, idx) => {
    const pt = labelPts[idx]!;
    const label = t(lang, `criteria.${key}`);
    const pScore = verdict.scores.pro[key];
    const cScore = verdict.scores.con[key];

    if (idx === 0) ctx.textAlign = 'center';
    else if (idx === 1 || idx === 2) ctx.textAlign = 'left';
    else ctx.textAlign = 'right';

    ctx.fillStyle = COLORS.ink;
    ctx.font = `700 18px ${FONT_STACK}`;
    ctx.fillText(label, pt.x, pt.y - 8);

    ctx.font = `700 14px ${MONO_STACK}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`${pScore} vs ${cScore}`, pt.x, pt.y + 12);
  });
}

export function renderVerdictCard(
  canvas: HTMLCanvasElement,
  params: {
    format: CardFormat;
    lang: Lang;
    config: MatchConfig;
    verdict: NormalizedVerdict;
    dateTimestamp?: number;
  },
): void {
  const { format, lang, config, verdict } = params;
  const dims = getCardDimensions(format);
  canvas.width = dims.width;
  canvas.height = dims.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pad = 52;
  const innerW = dims.width - pad * 2;
  const isSquare = format === 'square';

  drawPaperTexture(ctx, dims.width, dims.height);

  // Outer document frame
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, dims.width - 48, dims.height - 48);
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(32, 32, dims.width - 64, dims.height - 64);

  // Top Header Banner
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(pad, 48, innerW, 64);
  ctx.fillStyle = COLORS.paper;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `900 28px ${FONT_STACK}`;
  ctx.fillText(
    lang === 'zh-Hans'
      ? '《辩论裁决书》 · REBUTTAL RALLY'
      : 'DEBATE VERDICT · 辩论裁决书',
    pad + 22,
    80,
  );

  const dateObj = new Date(params.dateTimestamp ?? Date.now());
  const dateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
  ctx.textAlign = 'right';
  ctx.font = `700 16px ${MONO_STACK}`;
  ctx.fillText(
    `${t(lang, 'verdict.verdictIndex')}: ${verdict.verdictIndex}/100  |  ${dateStr}`,
    pad + innerW - 20,
    80,
  );

  // Topic block
  let cursorY = 138;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 15px ${FONT_STACK}`;
  ctx.fillText(
    lang === 'zh-Hans' ? '本场辩题 TOPIC' : 'DEBATE TOPIC',
    pad,
    cursorY,
  );
  cursorY += 24;

  ctx.fillStyle = COLORS.ink;
  ctx.font = `800 ${isSquare ? 28 : 32}px ${FONT_STACK}`;
  const topicLines = wrapTextGraphemeAware(
    config.topic.title[lang],
    innerW - 165,
    (s) => ctx.measureText(s).width,
    2,
  );
  for (const line of topicLines) {
    ctx.fillText(line, pad, cursorY);
    cursorY += isSquare ? 36 : 42;
  }

  // Winner stamp positioned top-right of topic area
  const winnerText =
    verdict.winner === 'pro'
      ? t(lang, 'verdict.winnerPro')
      : verdict.winner === 'con'
        ? t(lang, 'verdict.winnerCon')
        : t(lang, 'verdict.winnerDraw');
  drawVerdictStamp(ctx, dims.width - pad - 80, 198, lang, winnerText);

  // Scoreboard two-column bar
  const boardY = Math.max(cursorY + 12, isSquare ? 228 : 244);
  const colGap = 20;
  const colW = (innerW - colGap) / 2;
  const boardH = isSquare ? 94 : 108;

  // Pro Box
  drawRoundedRect(ctx, pad, boardY, colW, boardH, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = COLORS.pro;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = COLORS.pro;
  ctx.fillRect(pad, boardY, 12, boardH);
  ctx.textAlign = 'left';
  ctx.font = `800 20px ${FONT_STACK}`;
  const proTitle = wrapTextGraphemeAware(
    `${config.proName}`,
    colW - 135,
    (s) => ctx.measureText(s).width,
    1,
  )[0] ?? config.proName;
  ctx.fillText(proTitle, pad + 24, boardY + 18);

  ctx.fillStyle = COLORS.muted;
  ctx.font = `600 15px ${FONT_STACK}`;
  const proSub = wrapTextGraphemeAware(
    config.topic.proLabel[lang],
    colW - 135,
    (s) => ctx.measureText(s).width,
    1,
  )[0] ?? '';
  ctx.fillText(proSub, pad + 24, boardY + 48);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.pro;
  ctx.font = `900 42px ${MONO_STACK}`;
  ctx.fillText(String(verdict.totals.pro), pad + colW - 18, boardY + 18);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 14px ${MONO_STACK}`;
  ctx.fillText(`/ ${verdict.totals.maxPerSide}`, pad + colW - 18, boardY + 66);

  // Con Box
  const conX = pad + colW + colGap;
  drawRoundedRect(ctx, conX, boardY, colW, boardH, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = COLORS.con;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = COLORS.con;
  ctx.fillRect(conX, boardY, 12, boardH);
  ctx.textAlign = 'left';
  ctx.font = `800 20px ${FONT_STACK}`;
  const conTitle = wrapTextGraphemeAware(
    `${config.conName}`,
    colW - 135,
    (s) => ctx.measureText(s).width,
    1,
  )[0] ?? config.conName;
  ctx.fillText(conTitle, conX + 24, boardY + 18);

  ctx.fillStyle = COLORS.muted;
  ctx.font = `600 15px ${FONT_STACK}`;
  const conSub = wrapTextGraphemeAware(
    config.topic.conLabel[lang],
    colW - 135,
    (s) => ctx.measureText(s).width,
    1,
  )[0] ?? '';
  ctx.fillText(conSub, conX + 24, boardY + 48);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.con;
  ctx.font = `900 42px ${MONO_STACK}`;
  ctx.fillText(String(verdict.totals.con), conX + colW - 18, boardY + 18);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 14px ${MONO_STACK}`;
  ctx.fillText(`/ ${verdict.totals.maxPerSide}`, conX + colW - 18, boardY + 66);

  // Measure the text blocks before assigning vertical space to the radar.
  const measureWidth = (text: string) => ctx.measureText(text).width;
  const verdictFont = `800 ${isSquare ? 21 : 24}px ${FONT_STACK}`;
  const verdictTextOffset = 40;
  const verdictLineHeight = isSquare ? 27 : 30;
  ctx.font = verdictFont;
  const vLines = wrapTextGraphemeAware(
    `“${stripEnclosingQuotes(verdict.verdictLine)}”`,
    innerW - 40,
    measureWidth,
    2,
    '…”',
  );
  const verdictBoxH = verdictTextOffset + Math.max(1, vLines.length) * verdictLineHeight + 12;

  const quoteFont = `600 ${isSquare ? 16 : 18}px ${FONT_STACK}`;
  const quoteTextOffset = 37;
  const quoteLineHeight = isSquare ? 22 : 25;
  const quoteWidth = colW - 32;
  ctx.font = quoteFont;
  const measureHighlight = (quote: string | null) => {
    const content = quote ? stripEnclosingQuotes(quote) : '';
    const lines = wrapTextGraphemeAware(
      content ? `「${content}」` : t(lang, 'verdict.noHighlight'),
      quoteWidth,
      measureWidth,
      isSquare ? 4 : 6,
      content ? '…」' : '…',
    );
    return {
      lines,
      hasQuote: Boolean(content),
      height: quoteTextOffset + Math.max(1, lines.length) * quoteLineHeight + 12,
    };
  };
  const proHighlight = measureHighlight(verdict.highlights.pro);
  const conHighlight = measureHighlight(verdict.highlights.con);
  const footerY = dims.height - 92;
  const { radarCenterY, radarRadius, verdictY, highlightsY } = layoutCardBody(
    format,
    boardY + boardH,
    footerY - 12,
    verdictBoxH,
    Math.max(proHighlight.height, conHighlight.height),
  );

  // Radar section
  drawRadarChart(ctx, {
    cx: dims.width / 2,
    cy: radarCenterY,
    radius: radarRadius,
    lang,
    verdict,
  });

  // Verdict Line Box
  drawRoundedRect(ctx, pad, verdictY, innerW, verdictBoxH, 10);
  ctx.fillStyle = COLORS.paperDeep;
  ctx.fill();
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.stamp;
  ctx.font = `800 15px ${FONT_STACK}`;
  ctx.fillText(
    `${t(lang, 'verdict.verdictLine')} · ${t(lang, 'verdict.verdictIndex')} ${verdict.verdictIndex}/100`,
    pad + 20,
    verdictY + 13,
  );

  ctx.fillStyle = COLORS.ink;
  ctx.font = verdictFont;
  vLines.forEach((line, i) => {
    ctx.fillText(line, pad + 20, verdictY + verdictTextOffset + i * verdictLineHeight);
  });

  // Best-line quotes (2 columns)
  const drawQuoteCard = (
    x: number,
    color: string,
    sideLabel: string,
    highlight: ReturnType<typeof measureHighlight>,
  ) => {
    drawRoundedRect(ctx, x, highlightsY, colW, highlight.height, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = COLORS.rule;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = `800 15px ${FONT_STACK}`;
    const heading = wrapTextGraphemeAware(sideLabel, quoteWidth, measureWidth, 1)[0] ?? '';
    ctx.fillText(heading, x + 16, highlightsY + 12);

    ctx.fillStyle = highlight.hasQuote ? COLORS.ink : COLORS.muted;
    ctx.font = quoteFont;
    highlight.lines.forEach((line, i) => {
      ctx.fillText(line, x + 16, highlightsY + quoteTextOffset + i * quoteLineHeight);
    });
  };

  drawQuoteCard(
    pad,
    COLORS.pro,
    `${config.proName} · ${t(lang, 'verdict.highlights')}`,
    proHighlight,
  );
  drawQuoteCard(
    conX,
    COLORS.con,
    `${config.conName} · ${t(lang, 'verdict.highlights')}`,
    conHighlight,
  );

  // Footer + Disclaimer
  ctx.strokeStyle = COLORS.rule;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, footerY - 12);
  ctx.lineTo(dims.width - pad, footerY - 12);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 14px ${FONT_STACK}`;
  ctx.fillText(
    `made with Rebuttal Rally · 歪理法庭   |   ${SITE_URL}`,
    pad,
    footerY,
  );

  ctx.fillStyle = COLORS.muted;
  ctx.font = `500 12px ${FONT_STACK}`;
  const disclaimerLines = wrapTextGraphemeAware(
    t(lang, 'disclaimer.text'),
    innerW,
    (s) => ctx.measureText(s).width,
    2,
  );
  disclaimerLines.forEach((line, i) => {
    ctx.fillText(line, pad, footerY + 24 + i * 16);
  });
}

export async function exportCanvasPngBlob(
  canvas: HTMLCanvasElement,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG blob from canvas.'));
    }, 'image/png');
  });
}
