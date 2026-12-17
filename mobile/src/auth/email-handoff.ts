// Giriş ekranında yazılan e-postayı "Şifremi unuttum" ekranına taşır. Rota URL'sine (sorgu
// parametresi) konmaz: URL'ler gezinme kayıtlarında/hata raporlarında görünebilir. Yalnızca
// bellekte tutulur ve bir kez okunur.
let pendingEmail: string | null = null;

export function setHandoffEmail(email: string | null): void {
  pendingEmail = email && email.length > 0 ? email : null;
}

export function takeHandoffEmail(): string {
  const email = pendingEmail ?? '';
  pendingEmail = null;
  return email;
}
