import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { ConfigEditor } from './ConfigEditor';

it('numbers logical lines, indents YAML, saves on shortcut and allows keyboard exit', async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  function Editor() {
    const [value, setValue] = useState('limits:');
    return <ConfigEditor language="yaml" value={value} original="limits:" error="line 2: invalid"
      onEdit={setValue} onSave={() => save(value)} />;
  }
  const { container } = render(<><Editor /><button>Next</button></>);
  const editor = screen.getByRole('textbox');
  await user.click(editor);
  await user.keyboard('{End}{Enter}{Tab}x: 1{Enter}');
  expect(editor).toHaveValue('limits:\n  x: 1\n  ');
  expect(container.querySelectorAll('[data-line]')).toHaveLength(3);
  expect(container.querySelector('[data-error="true"]')).toHaveAttribute('data-line', '2');
  await user.keyboard('{Control>}s{/Control}');
  expect(save).toHaveBeenCalledWith('limits:\n  x: 1\n  ');
  await user.keyboard('{Escape}{Tab}');
  expect(screen.getByRole('button')).toHaveFocus();
});
