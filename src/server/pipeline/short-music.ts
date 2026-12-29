export function duckMusic(volume: number, duration: number) {
  return [
    "[voice]asplit=2[narration][control]",
    `[2:a]volume=${volume},atrim=duration=${duration}[bed]`,
    "[bed][control]sidechaincompress=threshold=0.025:ratio=8:attack=10:release=250[music]",
  ];
}
