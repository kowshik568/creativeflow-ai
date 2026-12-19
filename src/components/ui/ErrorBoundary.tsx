import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[CREATIVEFLOW] Unhandled UI error:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#09090B] p-6 text-[#F4F4F5]">
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#111114] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F07878]/30 bg-[#F07878]/10 text-[#F07878]">
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-sm font-semibold text-[#F4F4F5]">
                Workspace encountered a rendering error
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                {this.state.errorMessage ||
                  'Something unexpected interrupted the interface. Your local projects are preserved.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reload workspace
                </button>
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="rounded-lg border border-white/[0.08] bg-[#18181B] px-3.5 py-2 text-xs font-medium text-[#E4E4E7] hover:border-white/[0.16] hover:bg-[#27272A] transition-colors duration-150"
                >
                  Try recovering
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
