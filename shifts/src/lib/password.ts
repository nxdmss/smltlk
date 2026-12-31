// Only for manually chosen passwords. Generated credentials and login codes
// have their own formats and must keep working when these limits change.
export const passwordMin = 6;
const passwordMax = 128;
export const passwordHint = `От ${passwordMin} до ${passwordMax} символов`;

export function newPasswordError(input: string) {
  const value = input.normalize("NFC");
  const length = [...value].length;
  if (length < passwordMin || length > passwordMax) return passwordHint + ".";
  if (value !== value.trim() || /\p{Cc}/u.test(value))
    return "Уберите пробелы по краям и управляющие символы.";
  if (/^(.)\1+$/u.test(value)) return "Не повторяйте один символ.";
  return "";
}
