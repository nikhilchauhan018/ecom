import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error(error); } // later: send to monitoring (never render error details to the user)
  handleReset = () => {
    this.setState({ failed: false });
  };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="tw-mx-auto tw-my-16 tw-max-w-md tw-rounded-xl tw-border tw-border-solid tw-border-hair tw-bg-card tw-p-8 tw-text-center">
        <h1 className="tw-m-0 tw-text-xl tw-font-semibold tw-text-ink">Something went wrong</h1>
        <p className="tw-mt-2 tw-text-sm tw-text-muted">
          An unexpected error interrupted this screen. You can try again or reload the page.
        </p>
        <div className="tw-mt-5 tw-flex tw-flex-wrap tw-justify-center tw-gap-2.5">
          <button
            type="button"
            onClick={this.handleReset}
            className="tw-h-10 tw-rounded-lg tw-border tw-border-solid tw-border-field tw-bg-page tw-px-4 tw-text-sm tw-font-medium tw-text-ink"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="tw-h-10 tw-rounded-lg tw-border-0 tw-bg-[var(--c-btn-bg)] tw-px-4 tw-text-sm tw-font-medium tw-text-[var(--c-btn-fg)]"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
