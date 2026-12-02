import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class WebGLErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'WebGL sahnesi başlatılamadı.' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('WebGL scene error:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="webgl-fallback" role="alert">
          <h2>3D Stüdyo Başlatılamadı</h2>
          <p>{this.state.message}</p>
          <button
            type="button"
            className="studio-chip active"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Tekrar Dene
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
