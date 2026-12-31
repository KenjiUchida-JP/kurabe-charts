import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Revenue } from './revenue';

const container = document.querySelector('#chart');
if (container === null) throw new Error('#chart was not found');

createRoot(container).render(
    <StrictMode>
        <Revenue />
    </StrictMode>,
);
