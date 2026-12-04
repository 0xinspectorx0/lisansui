/**
 * Parola kuralı: yeni belirlenen her parola (üye olma, şifre sıfırlama,
 * parola değiştirme, panelden üye ekleme) en az MIN_PASSWORD_LENGTH karakter.
 * Girişte uzunluk denetlenmez — eski kısa parolalı hesaplar girebilsin.
 */
export const MIN_PASSWORD_LENGTH = 8;

export const PASSWORD_HINT = `en az ${MIN_PASSWORD_LENGTH} karakter`;

export function passwordTooShort(password: string | null | undefined): boolean {
  return (password || '').length < MIN_PASSWORD_LENGTH;
}

export function passwordLengthError(prefix: 'Parola' | 'Yeni parola' | 'Şifre' | 'Yeni şifre' = 'Parola'): string {
  return `${prefix} en az ${MIN_PASSWORD_LENGTH} karakter olmalı.`;
}
