import React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockHome = jest.fn();
jest.mock('../index', () => {
  const R = require('react');
  const { Text } = require('react-native');
  return {
    LazyAdminCmsHome: (p: Record<string, unknown>) => {
      mockHome(p);
      return R.createElement(Text, null, `home:${p.role}:${p.clubId ?? '-'}`);
    }
  };
});
import { CmsShell } from '../CmsShell';

afterEach(() => cleanup());
const user = (role: string, clubId?: string) => ({ uid: 'u1', email: 'a@college.edu', name: 'Ann', studentId: 'S', department: 'D', role, clubId, createdAt: '' }) as never;

describe('CmsShell', () => {
  it('passes the club owner role and club to the content home and offers Log out', async () => {
    const out = jest.fn();
    const ui = await render(<CmsShell user={user('club_owner', 'club-a')} onSignOut={out} />);
    expect(await ui.findByText('home:club_owner:club-a')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('cms-logout'));
    expect(out).toHaveBeenCalledTimes(1);
  });

  it('works for an editor without a club', async () => {
    const ui = await render(<CmsShell user={user('editor')} onSignOut={jest.fn()} />);
    expect(await ui.findByText('home:editor:-')).toBeTruthy();
  });
});

describe('lazy boundary', () => {
  it('loading the entry module does not load the form code', () => {
    let loaded = false;
    jest.isolateModules(() => {
      jest.doMock('../../../../cms/ContentForm', () => {
        loaded = true;
        return {};
      });
      jest.dontMock('../index');
      require('../index');
    });
    expect(loaded).toBe(false);
  });
});
