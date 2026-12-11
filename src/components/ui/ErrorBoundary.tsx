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
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#06070B] p-6 text-[#F4F6FA]">
        <div className="w-full max-w-md rounded-xl border border-[#232D44] bg-[#0B0E16] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F07878]/30 bg-[#F07878]/10 text-[#F07878]">
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-sm font-semibold text-[#F4F6FA]">
                Workspace encountered a rendering error
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#8E98AC]">
                {this.state.errorMessage ||
                  'Something unexpected interrupted the interface. Your local projects are preserved.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6C8DFF] px-3.5 py-2 text-xs font-semibold text-[#06070B] hover:bg-[#7FA0FF] transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reload workspace
                </button>
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="rounded-lg border border-[#242F46] bg-[#111624] px-3.5 py-2 text-xs font-medium text-[#DCE2EE] hover:bg-[#171E30] transition-colors"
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
