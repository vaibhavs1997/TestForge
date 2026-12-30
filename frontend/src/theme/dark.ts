// External libraries

// Shared constants

// Shared types

// Hooks

// Services

// Components

// Styles
import { spacing } from './spacing';
import { radius } from './radius';
import { shadows } from './shadows';
import { typography } from './typography';

export const darkTheme = {
  colors: {
    primary: '#5DD6C8',
    primaryHover: '#79E3D7',
    onPrimary: '#101720',
    selected: '#173C40',
    secondary: '#ADBBCB',
    background: '#101720',
    surface: '#182330',
    surfaceSecondary: '#202E3D',
    heading: '#EDF2F7',
    text: '#EDF2F7',
    textSecondary: '#ADBBCB',
    border: '#304052',
    success: '#75DDA5',
    warning: '#FEC84B',
    error: '#FDA29B',
    info: '#91CAFF',
  },
  spacing,
  radius,
  shadows,
  typography,
};

export type DarkTheme = typeof darkTheme;
