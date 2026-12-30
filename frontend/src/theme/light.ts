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

export const lightTheme = {
  colors: {
    primary: '#08776F',
    primaryHover: '#06645E',
    onPrimary: '#FFFFFF',
    selected: '#E4F4F1',
    secondary: '#526174',
    background: '#F6F8FA',
    surface: '#FFFFFF',
    surfaceSecondary: '#F0F3F6',
    heading: '#172333',
    text: '#344054',
    textSecondary: '#526174',
    border: '#DFE5EA',
    success: '#167348',
    warning: '#925600',
    error: '#B42318',
    info: '#175CD3',
  },
  spacing,
  radius,
  shadows,
  typography,
};

export type LightTheme = typeof lightTheme;
