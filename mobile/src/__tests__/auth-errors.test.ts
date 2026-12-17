import { authErrorMessageKey } from '@/auth/errors';
import {
  normalizeEmail,
  validateConfirmPassword,
  validateEmail,
  validateNewPassword,
  validateSignInPassword,
} from '@/auth/validation';

describe('authErrorMessageKey', () => {
  it('geçersiz kimlik bilgilerini invalidCredentials anahtarına eşler', () => {
    expect(authErrorMessageKey({ code: 'invalid_credentials' })).toBe(
      'auth.errors.invalidCredentials',
    );
    expect(authErrorMessageKey({ message: 'Invalid login credentials' })).toBe(
      'auth.errors.invalidCredentials',
    );
  });

  it('doğrulanmamış e-posta, kayıtlı kullanıcı ve zayıf şifre hatalarını eşler', () => {
    expect(authErrorMessageKey({ code: 'email_not_confirmed' })).toBe(
      'auth.errors.emailNotConfirmed',
    );
    expect(authErrorMessageKey({ message: 'User already registered' })).toBe(
      'auth.errors.userAlreadyRegistered',
    );
    expect(authErrorMessageKey({ code: 'weak_password' })).toBe('auth.errors.weakPassword');
  });

  it('hız sınırı, ağ ve bilinmeyen hataları doğru eşler', () => {
    expect(authErrorMessageKey({ status: 429 })).toBe('auth.errors.rateLimit');
    expect(authErrorMessageKey({ name: 'AuthRetryableFetchError' })).toBe('auth.errors.network');
    expect(authErrorMessageKey({ message: 'Network request failed' })).toBe('auth.errors.network');
    expect(authErrorMessageKey(new Error('unexpected'))).toBe('auth.errors.unknown');
    expect(authErrorMessageKey(null)).toBe('auth.errors.unknown');
  });
});

describe('auth validation', () => {
  it('e-posta boşluklarını temizler ve biçimi doğrular', () => {
    expect(normalizeEmail('  ali@ornek.com  ')).toBe('ali@ornek.com');
    expect(validateEmail('ali@ornek.com')).toBeNull();
    expect(validateEmail('gecersiz-eposta')).toBe('auth.validation.emailInvalid');
    expect(validateEmail('   ')).toBe('auth.validation.emailInvalid');
  });

  it('şifre ve şifre tekrar kurallarını doğrular', () => {
    expect(validateSignInPassword('')).toBe('auth.validation.passwordRequired');
    expect(validateSignInPassword('123')).toBeNull();
    expect(validateNewPassword('12345')).toBe('auth.validation.passwordTooShort');
    expect(validateNewPassword('123456')).toBeNull();
    expect(validateConfirmPassword('123456', '123457')).toBe('auth.validation.passwordMismatch');
    expect(validateConfirmPassword('123456', '123456')).toBeNull();
  });
});
