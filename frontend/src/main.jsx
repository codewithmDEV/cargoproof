import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

try {
  if (localStorage.getItem('cargoproof_theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
} catch {
  // Ignore storage restrictions
}

createRoot(document.getElementById('root')).render(<App />);
