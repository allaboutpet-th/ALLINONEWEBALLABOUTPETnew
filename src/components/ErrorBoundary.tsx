import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-surface-soft p-6">
          <div className="w-full max-w-md rounded-card border border-surface-100 bg-white p-8 text-center shadow-card">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-error-50">
              <svg className="h-6 w-6 text-error-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z" />
              </svg>
            </div>
            <h2 className="font-display text-lg text-primary-900">เกิดข้อผิดพลาด</h2>
            <p className="mt-2 text-sm text-surface-500">
              หน้านี้พบปัญหาขณะแสดงผล กรุณาลองใหม่อีกครั้ง หากยังพบปัญหา ลองรีเฟรชหน้าเว็บ
            </p>
            <div className="mt-6 flex justify-center gap-2">
              <button
                onClick={this.handleReset}
                className="rounded-pill bg-primary-900 px-5 py-2 text-sm font-medium text-primary-50 transition hover:bg-primary-800"
              >
                ลองใหม่
              </button>
              <button
                onClick={() => window.location.reload()}
                className="rounded-pill border border-surface-200 px-5 py-2 text-sm font-medium text-surface-600 transition hover:bg-surface-soft"
              >
                รีเฟรชหน้า
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
