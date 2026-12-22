// The Continuum D symbol and the custom wordmark, coloured by the theme.
import word from "../design/wordmark.json";
export function Symbol({ size = 28 }: { size?: number }) {
  return (
    <svg
      className="symbol"
      viewBox="16 16 96 96"
      width={size}
      height={size}
      aria-hidden
    >
      <path d="M16 16H64A48 48 0 0 1 64 112H16V88H64A24 24 0 0 0 64 40H40V64H16Z" />
      <path className="bar" d="M16 72H40V88H16Z" />
    </svg>
  );
}
export function Wordmark({ height = 20 }: { height?: number }) {
  const { x, width } = word.bar;
  const h = word.ascender + 40;
  return (
    <svg
      className="symbol letters"
      viewBox={`${word.left} ${-word.ascender} ${word.width - word.left} ${h}`}
      height={height}
      width={(height * (word.width - word.left)) / h}
      role="img"
      aria-label="Devanira"
    >
      <path d={word.path} />
      <path
        className="bar"
        d={`M${x} ${-word.ascender}h${width}v${width * 0.8}h-${width}Z`}
      />
    </svg>
  );
}
