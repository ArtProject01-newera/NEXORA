import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface WindowErrorBoundaryProps {
  windowTitle: string;
  children: React.ReactNode;
}

interface WindowErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class WindowErrorBoundary extends React.Component<
  WindowErrorBoundaryProps,
  WindowErrorBoundaryState
> {
  constructor(props: WindowErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): WindowErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error(`[ArtDesk Window Error: ${this.props.windowTitle}]`, error);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {this.props.windowTitle} encountered an issue
          </h3>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reload window
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
