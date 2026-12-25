export const MIN_TEXT_LENGTH = 3;
export const MAX_TEXT_LENGTH = 4000;
export const TEXT_CHARACTER_ERROR =
  'Разрешены только английские буквы, цифры, пробелы и знаки препинания.';
export const TEXT_VALIDATION_ERROR = `Введите от ${MIN_TEXT_LENGTH} до ${MAX_TEXT_LENGTH} символов. ${TEXT_CHARACTER_ERROR}`;

const INVALID_CHARACTERS = /[^\x20-\x7e\t\r\n\p{P}]/u;

export function hasAllowedTextCharacters(text: string): boolean {
  return !INVALID_CHARACTERS.test(text);
}
