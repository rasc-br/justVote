<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { X, Mail, Lock, ExternalLink, MailCheck, RefreshCw, LogOut } from 'lucide-vue-next';
import { useAuth } from '@/composables/useAuth';

const {
  user,
  isEmailVerified,
  showAuthModal,
  authBusy,
  verificationBusy,
  verificationMessage,
  authError,
  authErrorSource,
  loginWithGoogle,
  loginWithGoogleRedirect,
  loginWithEmail,
  registerWithEmail,
  resendVerificationEmail,
  recheckEmailVerification,
  logout,
  closeAuthModal,
} = useAuth();

const mode = ref<'signin' | 'signup'>('signin');
const email = ref('');
const password = ref('');

const needsEmailVerification = computed(() => Boolean(user.value && !isEmailVerified.value));

const isInIframe = computed(() => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
});

const currentAppUrl = computed(() => {
  return typeof window !== 'undefined' ? window.location.href : '';
});

watch(showAuthModal, (open) => {
  if (open) {
    email.value = '';
    password.value = '';
  }
});

async function handleEmailSubmit() {
  if (!email.value.trim() || !password.value) return;
  if (mode.value === 'signin') {
    await loginWithEmail(email.value, password.value);
  } else {
    await registerWithEmail(email.value, password.value);
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="showAuthModal"
      class="auth-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      @click.self="closeAuthModal"
      @keydown.esc="closeAuthModal"
    >
      <div class="auth-modal">
        <div class="auth-modal__header">
          <div>
            <h2 id="auth-modal-title" class="auth-modal__title">
              {{
                needsEmailVerification
                  ? 'Confirm your email'
                  : mode === 'signin'
                    ? 'Sign in to vote'
                    : 'Create an account'
              }}
            </h2>
            <p class="auth-modal__subtitle">
              {{
                needsEmailVerification
                  ? 'Verify that your email address exists before voting or creating categories.'
                  : 'One verified vote per category.'
              }}
            </p>
          </div>
          <button
            type="button"
            class="auth-modal__close"
            aria-label="Close sign in dialog"
            @click="closeAuthModal"
          >
            <X :size="18" />
          </button>
        </div>

        <div v-if="needsEmailVerification" class="verify-panel">
          <div class="verify-panel__box">
            <MailCheck :size="22" class="verify-panel__icon" aria-hidden="true" />
            <div>
              <p class="verify-panel__label">Confirmation link sent to:</p>
              <p class="verify-panel__email">{{ user?.email }}</p>
            </div>
          </div>

          <p class="verify-panel__help">
            Open the link in your email inbox (check spam if needed), then click
            <strong>I Verified My Email</strong> below.
          </p>

          <p v-if="verificationMessage" class="verify-ok" role="status">
            {{ verificationMessage }}
          </p>
          <p v-if="authError" class="auth-error" role="alert">
            {{ authError }}
          </p>

          <div class="verify-panel__actions">
            <button
              type="button"
              class="submit-btn"
              :disabled="verificationBusy"
              @click="recheckEmailVerification"
            >
              <RefreshCw :size="16" aria-hidden="true" />
              <span>{{ verificationBusy ? 'Checking...' : 'I Verified My Email' }}</span>
            </button>

            <button
              type="button"
              class="secondary-verify-btn"
              :disabled="verificationBusy"
              @click="resendVerificationEmail"
            >
              <Mail :size="15" aria-hidden="true" />
              <span>Resend Confirmation Email</span>
            </button>

            <button
              type="button"
              class="switch-btn verify-panel__signout"
              :disabled="verificationBusy"
              @click="logout"
            >
              <LogOut :size="14" aria-hidden="true" />
              <span>Sign out and use a different account</span>
            </button>
          </div>
        </div>

        <template v-else>
          <button
            type="button"
            class="google-btn"
            :disabled="authBusy"
            @click="loginWithGoogle"
          >
            <span class="google-btn__mark" aria-hidden="true">G</span>
            <span>{{ authBusy ? 'Connecting...' : 'Continue with Google' }}</span>
          </button>

          <div v-if="authError && authErrorSource === 'google'" class="auth-error auth-error--top" role="alert">
            <p>{{ authError }}</p>
            <div class="auth-error__actions">
              <a
                v-if="isInIframe && currentAppUrl"
                :href="currentAppUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="auth-error__action"
              >
                <ExternalLink :size="14" aria-hidden="true" />
                <span>Open app in new tab</span>
              </a>
              <button
                v-else
                type="button"
                class="auth-error__action"
                :disabled="authBusy"
                @click="loginWithGoogleRedirect"
              >
                <span>Use redirect sign-in instead</span>
              </button>
            </div>
          </div>

          <div class="divider">
            <span>or with email</span>
          </div>

          <form class="auth-form" @submit.prevent="handleEmailSubmit">
            <label class="field">
              <span class="field__label">Email</span>
              <span class="field__input-wrap">
                <Mail :size="16" class="field__icon" aria-hidden="true" />
                <input
                  v-model="email"
                  type="email"
                  required
                  autocomplete="email"
                  placeholder="you@example.com"
                  class="field__input"
                />
              </span>
            </label>

            <label class="field">
              <span class="field__label">Password</span>
              <span class="field__input-wrap">
                <Lock :size="16" class="field__icon" aria-hidden="true" />
                <input
                  v-model="password"
                  type="password"
                  required
                  minlength="6"
                  :autocomplete="mode === 'signin' ? 'current-password' : 'new-password'"
                  placeholder="At least 6 characters"
                  class="field__input"
                />
              </span>
            </label>

            <p v-if="authError && authErrorSource !== 'google'" class="auth-error" role="alert">
              {{ authError }}
            </p>

            <button type="submit" class="submit-btn" :disabled="authBusy">
              {{ authBusy ? 'Please wait...' : mode === 'signin' ? 'Sign In' : 'Create Account' }}
            </button>
          </form>

          <div class="auth-modal__footer">
            <button
              type="button"
              class="switch-btn"
              @click="mode = mode === 'signin' ? 'signup' : 'signin'"
            >
              {{
                mode === 'signin'
                  ? 'Need an account? Create one with email'
                  : 'Already have an account? Sign in'
              }}
            </button>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.auth-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background-color: rgba(5, 5, 8, 0.8);
  backdrop-filter: blur(4px);
}

.auth-modal {
  width: 100%;
  max-width: 420px;
  padding: 24px;
  @include retro-card(false);

  &__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 20px;
  }

  &__title {
    font-size: 1.375rem;
    font-weight: 800;
    color: $text-primary;
  }

  &__subtitle {
    margin-top: 4px;
    font-size: 0.875rem;
    color: $text-secondary;
  }

  &__close {
    @include touch-target(40px);
    @include focus-ring;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 1px solid $border-subtle;
    border-radius: $radius-sm;
    color: $text-secondary;

    &:hover {
      border-color: $accent-amber;
      color: $text-primary;
    }
  }

  &__footer {
    margin-top: 16px;
    text-align: center;
  }
}

.google-btn {
  width: 100%;
  min-height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  border: 2px solid $border-strong;
  border-radius: $radius-sm;
  background-color: $bg-elevated;
  color: $text-primary;
  font-size: 0.9375rem;
  font-weight: 700;
  transition: border-color 150ms ease, background-color 150ms ease;
  @include focus-ring;

  &:hover:not(:disabled) {
    border-color: $accent-amber;
    background-color: #252936;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &__mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 4px;
    background-color: $text-primary;
    color: $bg-canvas;
    font-family: $font-display;
    font-weight: 800;
    font-size: 0.875rem;
  }
}

.divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-block: 18px;
  color: $text-muted;
  font-size: 0.75rem;
  font-weight: 600;

  &::before,
  &::after {
    content: '';
    flex: 1;
    height: 1px;
    background-color: $border-subtle;
  }
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    font-size: 0.8125rem;
    font-weight: 600;
    color: $text-secondary;
  }

  &__input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  &__icon {
    position: absolute;
    left: 12px;
    color: $text-muted;
    pointer-events: none;
  }

  &__input {
    width: 100%;
    min-height: 44px;
    padding: 0 12px 0 38px;
    background-color: $bg-input;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-primary;
    font-size: 0.9375rem;
    @include focus-ring;

    &::placeholder {
      color: $text-muted;
    }
  }
}

.auth-error {
  padding: 10px 12px;
  border-radius: $radius-sm;
  border: 1px solid $accent-red;
  background-color: rgba(242, 95, 92, 0.12);
  color: #ffb3b1;
  font-size: 0.8125rem;
  line-height: 1.45;

  &--top {
    margin-top: 12px;
  }

  &__actions {
    margin-top: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid rgba(255, 179, 177, 0.45);
    border-radius: $radius-sm;
    background-color: rgba(242, 95, 92, 0.16);
    color: $text-primary;
    font-size: 0.8125rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition: border-color 150ms ease, background-color 150ms ease;
    @include focus-ring;

    &:hover:not(:disabled) {
      border-color: $accent-amber;
      background-color: rgba(242, 183, 5, 0.15);
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  }
}

.submit-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  border: 0;
  border-radius: $radius-sm;
  background-color: $accent-amber;
  color: $accent-amber-ink;
  font-size: 0.9375rem;
  font-weight: 700;
  transition: background-color 150ms ease;
  @include focus-ring;

  &:hover:not(:disabled) {
    background-color: $accent-amber-hover;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.verify-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;

  &__box {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    background-color: $bg-elevated;
    border: 1px solid $accent-teal;
    border-radius: $radius-sm;
  }

  &__icon {
    color: $accent-teal;
    flex-shrink: 0;
  }

  &__label {
    font-size: 0.75rem;
    color: $text-secondary;
  }

  &__email {
    font-size: 0.9375rem;
    font-weight: 700;
    color: $text-primary;
    word-break: break-word;
  }

  &__help {
    font-size: 0.875rem;
    color: $text-secondary;
    line-height: 1.45;

    strong {
      color: $text-primary;
    }
  }

  &__actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__signout {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
}

.verify-ok {
  padding: 10px 12px;
  border-radius: $radius-sm;
  border: 1px solid $accent-teal;
  background-color: rgba(46, 196, 182, 0.12);
  color: #8bf0e6;
  font-size: 0.8125rem;
  line-height: 1.45;
}

.secondary-verify-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
  color: $text-primary;
  font-size: 0.875rem;
  font-weight: 600;
  @include focus-ring;

  &:hover:not(:disabled) {
    border-color: $accent-amber;
    color: $accent-amber;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.switch-btn {
  background: transparent;
  border: 0;
  color: $text-secondary;
  font-size: 0.8125rem;
  font-weight: 500;
  padding: 6px 8px;
  text-decoration: underline;
  text-underline-offset: 3px;
  @include focus-ring;

  &:hover {
    color: $accent-amber;
  }
}
</style>
