import '@testing-library/jest-dom/vitest';

// jsdom has no dialog top layer, so expose the open state for UI tests.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
}
