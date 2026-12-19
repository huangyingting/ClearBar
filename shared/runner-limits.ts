/** Bounds shared by the browser runner and its isolated document. */
export const browserRunnerLimits = Object.freeze({
  codeUnits:40_000,
  cases:50,
  inputBytes:256*1024,
  responseBytes:256*1024,
  valueBytes:64*1024,
  valueDepth:20,
  valueNodes:10_000,
  labelUnits:200,
  diagnosticUnits:500,
  executionMilliseconds:2_000,
  responseMilliseconds:6_000,
});
