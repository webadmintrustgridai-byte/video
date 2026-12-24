/** Turns a failed Google Sheets request into a message for the person using the app. */
export function sheetError(
  error: unknown,
  noAnswer = "Google Sheets did not answer. Check the connection and try again",
): string {
  const text = error instanceof Error ? error.message : "";
  if (/Unknown POST action/.test(text)) {
    return "The Apps Script is an older version. Paste the new Code.gs and deploy it again";
  }
  if (/Invalid API Key/.test(text)) return "The Google Sheets key is wrong";
  // Messages from the script are already written for people; network ones are not.
  if (!text || /fetch|HTTP|abort|JSON|token/i.test(text)) {
    return noAnswer;
  }
  return text;
}
