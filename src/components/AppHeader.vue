<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { LogOut, UserCheck } from 'lucide-vue-next';
import { useAuth } from '@/composables/useAuth';
import PWAInstallButton from '@/components/PWAInstallButton.vue';

const { user, canParticipate, isEmailVerified, isAdmin, openAuthModal, logout } = useAuth();
</script>

<template>
  <header class="topbar">
    <div class="app-container topbar__inner">
      <RouterLink to="/" class="topbar__brand">JustVote</RouterLink>

      <nav class="topbar__nav" aria-label="Primary">
        <RouterLink to="/" class="topbar__link">Categories</RouterLink>
        <RouterLink v-if="canParticipate" to="/create" class="topbar__link">Create</RouterLink>
        <RouterLink v-if="isAdmin" to="/admin" class="topbar__link">Admin</RouterLink>
      </nav>

      <div class="topbar__actions">
        <PWAInstallButton />

        <template v-if="user">
          <span class="topbar__user" :title="user.email || user.uid">
            <UserCheck :size="15" aria-hidden="true" />
            <span class="topbar__username">{{ user.displayName || user.email?.split('@')[0] || 'Member' }}</span>
          </span>
          <button
            v-if="!isEmailVerified"
            type="button"
            class="topbar__auth-btn"
            @click="openAuthModal"
          >
            Verify Email
          </button>
          <button
            type="button"
            class="topbar__auth-btn topbar__auth-btn--secondary"
            @click="logout"
          >
            <LogOut :size="15" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </template>

        <button
          v-else
          type="button"
          class="topbar__auth-btn"
          @click="openAuthModal"
        >
          Sign In
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background-color: rgba(14, 15, 19, 0.94);
  backdrop-filter: blur(8px);
  border-bottom: 2px solid $border-subtle;

  &__inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 58px;

    @media (min-width: $bp-md) {
      gap: 32px;
      min-height: 64px;
    }
  }

  &__brand {
    font-family: $font-display;
    font-size: 1.25rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: $accent-amber;
    white-space: nowrap;
    flex-shrink: 0;
    @include focus-ring;
  }

  &__nav {
    display: flex;
    align-items: center;
    gap: 16px;

    @media (min-width: $bp-md) {
      gap: 24px;
    }
  }

  &__link {
    font-size: 0.9375rem;
    font-weight: 600;
    color: $text-secondary;
    white-space: nowrap;
    flex-shrink: 0;
    padding-block: 6px;
    border-bottom: 2px solid transparent;
    transition: color 150ms ease, border-color 150ms ease;
    @include focus-ring;

    &:hover,
    &.router-link-active {
      color: $text-primary;
    }

    &.router-link-active {
      border-bottom-color: $accent-amber;
    }
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  &__user {
    display: none;
    align-items: center;
    gap: 6px;
    color: $text-secondary;
    font-size: 0.8125rem;
    font-weight: 500;
    max-width: 140px;

    @media (min-width: $bp-md) {
      display: inline-flex;
    }
  }

  &__username {
    @include truncate;
  }

  &__auth-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 14px;
    border: 2px solid $accent-amber;
    border-radius: $radius-sm;
    background-color: $accent-amber;
    color: $accent-amber-ink;
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease;
    @include focus-ring;

    &:hover {
      background-color: $accent-amber-hover;
      border-color: $accent-amber-hover;
    }

    &--secondary {
      background-color: $bg-elevated;
      border-color: $border-strong;
      color: $text-primary;

      &:hover {
        background-color: #252936;
        border-color: $accent-amber;
      }
    }
  }
}
</style>
