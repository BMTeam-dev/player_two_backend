import { onIdTokenChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth, googleProvider } from './firebase';

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'notModerator'; user: User }
  | { status: 'moderator'; user: User };

interface AuthContextValue {
  state: AuthState;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(
    () =>
      onIdTokenChanged(auth, async user => {
        if (!user) {
          setState({ status: 'signedOut' });
          return;
        }
        // A claim só é conferida de verdade nas callables; aqui decide só o que mostrar.
        const { claims } = await user.getIdTokenResult();
        setState({ status: claims.moderator === true ? 'moderator' : 'notModerator', user });
      }),
    [],
  );

  const value: AuthContextValue = {
    state,
    async signIn() {
      const { user } = await signInWithPopup(auth, googleProvider);
      // Força um token novo: quem acabou de ganhar a claim não precisa sair e entrar.
      await user.getIdToken(true);
      const { claims } = await user.getIdTokenResult();
      setState({ status: claims.moderator === true ? 'moderator' : 'notModerator', user });
    },
    signOut: () => signOut(auth),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth fora do AuthProvider');
  }
  return value;
}
