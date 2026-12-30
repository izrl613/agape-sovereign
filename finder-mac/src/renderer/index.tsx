import { render } from 'react';
import App from './App';

const rootElement = document.getElementById('root');
if (rootElement) {
  render(<App />, rootElement);
}