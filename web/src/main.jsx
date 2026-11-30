import React from 'react';
import { createRoot } from 'react-dom/client';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import Gate from './Gate.jsx';
window.ExcelJS = ExcelJS;
import './styles.css';

document.documentElement.dir = 'rtl';
document.documentElement.lang = 'he';
createRoot(document.getElementById('root')).render(<Gate />);
