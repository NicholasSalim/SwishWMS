"use client";

// Pure TypeScript Code-128B encoder for crisp, scannable SVG barcode labels.
const CODE128_PATTERNS: readonly string[] = [
  "212222","222122","222221","121223","121322","131222","122213","122312",
  "132212","221213","221312","231212","112232","122132","122231","113222",
  "123122","123221","223211","221132","221231","213212","223112","312131",
  "311222","321122","321221","312212","322112","322211","212123","212321",
  "232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121",
  "313121","211331","231131","213113","213311","213131","311123","311321",
  "331121","312113","312311","332111","314111","221411","431111","111224",
  "111422","121124","121421","141122","141221","112214","112412","122114",
  "122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112",
  "421211","212141","214121","412121","111143","111341","131141","114113",
  "114311","411113","411311","113141","114131","311141","411131","211412",
  "211214","211232","2331112",
];

function encodeCode128B(value: string): string {
  const startCode = 104;
  const codes: number[] = [startCode];
  let checksum = startCode;

  for (let i = 0; i < value.length; i += 1) {
    const charCode = value.charCodeAt(i);
    if (charCode < 32 || charCode > 126) continue;
    const sym = charCode - 32;
    const position = codes.length;
    codes.push(sym);
    checksum += sym * position;
  }

  codes.push(checksum % 103);
  codes.push(106); // Stop symbol

  return codes.map((c) => CODE128_PATTERNS[c] ?? "").join("");
}

function computeCode128Bars(value: string): {
  bars: Array<{ x: number; w: number }>;
  totalWidth: number;
} {
  const widths = encodeCode128B(value);
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 10; // Quiet zone

  for (let i = 0; i < widths.length; i += 1) {
    const w = Number(widths[i]);
    if (i % 2 === 0) {
      bars.push({ x: cursor, w });
    }
    cursor += w;
  }

  return { bars, totalWidth: cursor + 10 };
}

export function createCode128SvgElement(
  doc: Document,
  value: string,
  height = 54,
): SVGSVGElement {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const { bars, totalWidth } = computeCode128Bars(value);

  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Barcode ${value}`);
  svg.setAttribute("viewBox", `0 0 ${totalWidth} ${height}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");

  const bg = doc.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "0");
  bg.setAttribute("y", "0");
  bg.setAttribute("width", String(totalWidth));
  bg.setAttribute("height", String(height));
  bg.setAttribute("fill", "#ffffff");
  svg.appendChild(bg);

  for (const bar of bars) {
    const rect = doc.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(bar.x));
    rect.setAttribute("y", "2");
    rect.setAttribute("width", String(bar.w));
    rect.setAttribute("height", String(height - 4));
    rect.setAttribute("fill", "#000000");
    svg.appendChild(rect);
  }

  return svg;
}

export function BarcodeSvg({
  value,
  height = 48,
}: {
  value: string;
  height?: number;
}) {
  const { bars, totalWidth } = computeCode128Bars(value);

  return (
    <svg
      role="img"
      aria-label={`Barcode ${value}`}
      viewBox={`0 0 ${totalWidth} ${height}`}
      className="h-12 w-full max-w-[240px] rounded bg-white p-1.5"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect x={0} y={0} width={totalWidth} height={height} fill="#ffffff" />
      {bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={2}
          width={bar.w}
          height={height - 4}
          fill="#000000"
        />
      ))}
    </svg>
  );
}
