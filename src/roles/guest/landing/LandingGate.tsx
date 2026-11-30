/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AuthResponse } from '@/types/auth';
import { ChapterReaderModal } from '@/shared/modals/ChapterReaderModal';
import { AuthGateModal, type AuthGateMode } from './AuthGateModal';
import {
  clearPendingAction,
  consumePendingAction,
  resumePathFor,
  savePendingAction,
  type PendingAction,
} from './pendingAction';

export type AuthSuccessHandler = (response: AuthResponse, redirect?: string) => void;

export interface LandingGateValue {
  isAuthenticated: boolean;
  /**
   * Cổng đăng nhập dùng chung cho cả trang chủ. Đã đăng nhập: chạy `onAllowed` (hoặc sang thẳng
   * trang thanh toán của việc đó). Khách: lưu việc đang chờ và mở hộp đăng nhập; đăng nhập xong
   * App đưa tới đúng trang thanh toán / mở khóa.
   */
  requireAuth: (action: PendingAction, onAllowed?: () => void) => void;
  /** Mở hộp đăng nhập / đăng ký không kèm việc nào (nút "Đăng nhập" trên thanh điều hướng). */
  openAuth: (mode?: AuthGateMode) => void;
  /**
   * Đọc thử: khách mở trình đọc ngay, không cần đăng nhập. Trang ngoài phần xem trước của chương
   * trả phí có nút mở khóa, nút đó đi qua `requireAuth({ type: 'BUY_CHAPTER' })`.
   */
  openReader: (seriesId: string, chapterId: string) => void;
}

const LandingGateContext = createContext<LandingGateValue | null>(null);

export const useLandingGate = (): LandingGateValue => {
  const ctx = useContext(LandingGateContext);
  if (!ctx) throw new Error('useLandingGate must be used inside <LandingGateProvider>');
  return ctx;
};

interface LandingGateProviderProps {
  isAuthenticated?: boolean;
  onLoginSuccess?: AuthSuccessHandler;
  onRegisterSuccess?: AuthSuccessHandler;
  children: React.ReactNode;
}

export const LandingGateProvider: React.FC<LandingGateProviderProps> = ({
  isAuthenticated = false,
  onLoginSuccess,
  onRegisterSuccess,
  children,
}) => {
  const navigate = useNavigate();
  const [gate, setGate] = useState<{ action: PendingAction; mode: AuthGateMode } | null>(null);
  const [reading, setReading] = useState<{ seriesId: string; chapterId: string } | null>(null);

  const requireAuth = useCallback(
    (action: PendingAction, onAllowed?: () => void) => {
      if (isAuthenticated) {
        if (onAllowed) onAllowed();
        else {
          const path = resumePathFor(action);
          if (path) navigate(path);
        }
        return;
      }
      savePendingAction(action);
      setGate({ action, mode: 'login' });
    },
    [isAuthenticated, navigate],
  );

  const openAuth = useCallback((mode: AuthGateMode = 'login') => {
    clearPendingAction();
    setGate({ action: { type: 'LOGIN' }, mode });
  }, []);

  const openReader = useCallback(
    (seriesId: string, chapterId: string) => setReading({ seriesId, chapterId }),
    [],
  );

  const closeGate = () => {
    clearPendingAction();
    setGate(null);
  };

  const finish = (handler: AuthSuccessHandler | undefined) => (response: AuthResponse) => {
    const redirect = consumePendingAction(gate?.action ?? null);
    setGate(null);
    setReading(null);
    if (handler) handler(response, redirect);
    else if (redirect) navigate(redirect);
  };

  const value = useMemo(
    () => ({ isAuthenticated, requireAuth, openAuth, openReader }),
    [isAuthenticated, requireAuth, openAuth, openReader],
  );

  return (
    <LandingGateContext.Provider value={value}>
      {children}

      {reading && (
        <ChapterReaderModal
          isOpen
          chapterId={reading.chapterId}
          onClose={() => setReading(null)}
          trackReading
          onUnlock={() => {
            const { seriesId, chapterId } = reading;
            setReading(null);
            requireAuth({ type: 'BUY_CHAPTER', seriesId, chapterId });
          }}
        />
      )}

      <AuthGateModal
        action={gate?.action ?? null}
        initialMode={gate?.mode}
        onClose={closeGate}
        onLoginSuccess={finish(onLoginSuccess)}
        onRegisterSuccess={finish(onRegisterSuccess)}
      />
    </LandingGateContext.Provider>
  );
};
