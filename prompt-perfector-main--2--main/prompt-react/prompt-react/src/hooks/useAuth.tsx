import { useState, useEffect, createContext, useContext, ReactNode } from "react";
import { djangoAuth, getUser, getToken, clearToken } from "@/integrations/django/client";

interface DjangoUser {
  id: string;
  email: string;
}

interface AuthContextType {
  user: DjangoUser | null;
  loading: boolean;
  signOut: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signOut: async () => {},
  signIn: async () => {},
  signUp: async () => {},
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<DjangoUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    const storedUser = getUser();
    if (token && storedUser) {
      setUser(storedUser);
    }
    setLoading(false);
  }, []);

  const signIn = async (email: string, password: string) => {
    const data = await djangoAuth.signInWithPassword(email, password);
    setUser(data.user);
  };

  const signUp = async (email: string, password: string, displayName?: string) => {
    const data = await djangoAuth.signUp(email, password, displayName);
    setUser(data.user);
  };

  const signOut = async () => {
    await djangoAuth.signOut();
    clearToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signOut, signIn, signUp }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);