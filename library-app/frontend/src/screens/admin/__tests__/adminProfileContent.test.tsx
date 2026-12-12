import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { AdminProfileTab } from '../AdminProfileTab';

afterEach(() => cleanup());
const base = { safeTopPadding: 10, currentAdmin: null, onOpenTerms: jest.fn(), onSignOut: jest.fn() };

describe('AdminProfileTab Content & settings row', () => {
  it('is hidden unless onOpenContent is passed', async () => {
    const ui = await render(<AdminProfileTab {...base} />);
    expect(ui.queryByText('Content & settings')).toBeNull();
  });
  it('shows the row and calls the handler', async () => {
    const open = jest.fn();
    const ui = await render(<AdminProfileTab {...base} onOpenContent={open} />);
    await fireEvent.press(ui.getByText('Content & settings'));
    expect(open).toHaveBeenCalledTimes(1);
  });
});
