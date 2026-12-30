// Preserve opacity utilities such as bg-primary/10 with theme variables.
const color = name => ({ opacityValue }) => {
  const value = 'var(--color-' + name + ')';
  return opacityValue === undefined ? value : 'color-mix(in srgb, ' + value + ' calc(' + opacityValue + ' * 100%), transparent)';
};

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        'primary': color('primary'),
        'primary-hover': color('primary-hover'),
        'on-primary': color('on-primary'),
        'selected': color('selected'),
        'secondary': color('secondary'),
        'background': color('background'),
        'surface': color('surface'),
        'surface-secondary': color('surface-secondary'),
        'heading': color('heading'),
        'text': color('text'),
        'text-secondary': color('text-secondary'),
        'border': color('border'),
        'success': color('success'),
        'warning': color('warning'),
        'error': color('error'),
        'info': color('info'),
      },
      fontSize: { support: ['13px', '20px'] },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        xxl: '48px',
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '8px',
        xl: '8px',
        '2xl': '8px',
        full: '9999px',
      },
      boxShadow: {
        sm: '0 1px 2px rgba(0, 0, 0, 0.05)',
        md: '0 4px 6px rgba(0, 0, 0, 0.1)',
        lg: '0 10px 15px rgba(0, 0, 0, 0.1)',
        xl: '0 20px 25px rgba(0, 0, 0, 0.15)',
      },
    },
  },
  plugins: [],
};