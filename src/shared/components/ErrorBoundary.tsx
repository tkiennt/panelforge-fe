import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { getInitialLanguage, translate } from '@/lib/i18n';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  /** Đổi giá trị (vd. đường dẫn trang) thì bỏ màn lỗi: chuyển trang khác không còn kẹt ở lỗi cũ. */
  resetKey?: unknown;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
  }

  public componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className='flex-1 min-h-[50vh] flex items-center justify-center p-6'>
          <div className='max-w-md w-full bg-studio-paper-pure border border-studio-danger/30 rounded-2xl p-6 shadow-lg text-center space-y-4'>
            <div className='w-12 h-12 rounded-full bg-studio-danger-soft text-studio-danger flex items-center justify-center mx-auto'>
              <AlertTriangle className='w-6 h-6' />
            </div>
            <div>
              <h2 className='text-base font-bold text-studio-ink'>
                {this.props.fallbackTitle ||
                  translate(
                    'common.components.errorBoundary.defaultTitle',
                    undefined,
                    getInitialLanguage(),
                  )}
              </h2>
              <p className='text-xs text-studio-ink-muted mt-1 font-mono break-words bg-studio-paper-warm p-2.5 rounded-lg border border-studio-line-soft text-left max-h-40 overflow-y-auto'>
                {this.state.error?.message ||
                  translate(
                    'common.components.errorBoundary.unknownError',
                    undefined,
                    getInitialLanguage(),
                  )}
              </p>
            </div>
            <button
              type='button'
              onClick={this.handleReset}
              className='inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-studio-accent hover:bg-studio-accent text-studio-paper-pure text-xs font-semibold shadow-xs transition-colors cursor-pointer'
            >
              <RefreshCw className='w-3.5 h-3.5' />
              <span>
                {translate(
                  'common.components.errorBoundary.reloadPage',
                  undefined,
                  getInitialLanguage(),
                )}
              </span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
