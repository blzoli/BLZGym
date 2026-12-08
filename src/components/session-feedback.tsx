import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform, ToastAndroid } from 'react-native';
import { Portal, Snackbar } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type SessionMessage = 'Session saved' | 'Session discarded';

const SessionFeedback = createContext<(message: SessionMessage) => void>(() => {});

export function useSessionFeedback() {
  return useContext(SessionFeedback);
}

export function SessionFeedbackProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<SessionMessage | null>(null);
  const { bottom } = useSafeAreaInsets();

  function show(message: SessionMessage) {
    if (Platform.OS === 'android') {
      ToastAndroid.show(message, ToastAndroid.SHORT);
    } else {
      setMessage(message);
    }
  }

  return (
    <SessionFeedback.Provider value={show}>
      {children}
      {Platform.OS !== 'android' && (
        <Portal>
          <Snackbar visible={message !== null} onDismiss={() => setMessage(null)} wrapperStyle={{ bottom: bottom + 52 }}>
            {message}
          </Snackbar>
        </Portal>
      )}
    </SessionFeedback.Provider>
  );
}
