import type { Frame } from './stories';
import { getPitchPlayer, type PitchPalette } from './pitchSettings';

// Match the proportions of the interactive pitch in pitch.module.css.
export function drawRecordedPitch(
  context: CanvasRenderingContext2D,
  positions: Frame['positions'],
  palette: PitchPalette,
  portraits: ReadonlyMap<string, HTMLImageElement>,
) {
  const { width, height } = context.canvas;
  const left = width * .06;
  const right = width - left;
  const top = height * .075;
  const fieldWidth = right - left;
  const fieldHeight = height - 2 * top;
  const midfield = width / 2;
  const centerY = height / 2;

  for (let stripe = 0; stripe < 10; stripe++) {
    context.fillStyle = palette.stripes[stripe % 2];
    context.fillRect(stripe * width / 10, 0, width / 10, height);
  }

  context.strokeStyle = 'rgba(255,255,255,.68)';
  context.lineWidth = 1.5;
  context.strokeRect(left, top, fieldWidth, fieldHeight);
  context.beginPath();
  context.moveTo(midfield, top);
  context.lineTo(midfield, top + fieldHeight);
  context.stroke();
  context.beginPath();
  context.arc(midfield, centerY, fieldWidth * .0875, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = context.strokeStyle;
  context.beginPath();
  context.arc(midfield, centerY, 2, 0, Math.PI * 2);
  context.fill();

  for (const [widthRatio, heightRatio] of [[.16, .59], [.06, .28]]) {
    const boxWidth = fieldWidth * widthRatio;
    const boxHeight = fieldHeight * heightRatio;
    context.strokeRect(left, centerY - boxHeight / 2, boxWidth, boxHeight);
    context.strokeRect(right - boxWidth, centerY - boxHeight / 2, boxWidth, boxHeight);
  }
  const goalWidth = fieldWidth * .027;
  const goalHeight = fieldHeight * .15;
  context.strokeRect(left - goalWidth, centerY - goalHeight / 2, goalWidth, goalHeight);
  context.strokeRect(right, centerY - goalHeight / 2, goalWidth, goalHeight);

  context.font = '800 15px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  positions.forEach(([x, y], index) => {
    const { number, color, textColor, photo, borderColor } = getPitchPlayer(palette, index);
    const markerX = left + x / 100 * fieldWidth;
    const markerY = top + y / 100 * fieldHeight;
    const radius = 17.75;
    const image = photo ? portraits.get(photo) : undefined;
    context.beginPath();
    context.arc(markerX, markerY, radius, 0, Math.PI * 2);
    if (image) {
      context.save();
      context.clip();
      context.drawImage(image, markerX - radius, markerY - radius, radius * 2, radius * 2);
      context.lineWidth = 9;
      context.strokeStyle = borderColor;
      context.stroke();
      context.restore();
      return;
    }
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = '#173a32';
    context.stroke();
    context.fillStyle = textColor;
    context.fillText(String(number), markerX, markerY + .5);
  });
}
