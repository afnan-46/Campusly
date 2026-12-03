import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { MESSAGE_POLL_MS } from '../config';

// Repeats fn while this page is open and the app is in front.
export function usePoll(fn) {
  useFocusEffect(useCallback(() => {
    const id = setInterval(() => { if (AppState.currentState === 'active') fn(); }, MESSAGE_POLL_MS);
    return () => clearInterval(id);
  }, [fn]));
}
