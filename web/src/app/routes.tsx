import type { JSX } from 'react';
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router';

import { AtlasPage } from '../archive/AtlasPage.tsx';
import { HeardPage } from '../archive/HeardPage.tsx';
import { DrivePage } from '../drive/DrivePage.tsx';
import { DriveProvider } from '../drive/drive-state.tsx';
import { LeavePage } from '../leave/LeavePage.tsx';
import { ArchiveVersionProvider } from '../lib/data.ts';
import { DemoClockProvider } from '../lib/demo-clock.tsx';
import { PlayerProvider } from '../lib/player.tsx';
import { TravelerProvider } from '../lib/traveler.tsx';

const router = createBrowserRouter([
  { path: '/', element: <DrivePage /> },
  { path: '/leave', element: <LeavePage /> },
  { path: '/archive', element: <AtlasPage /> },
  { path: '/archive/heard', element: <HeardPage /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);

export function App(): JSX.Element {
  return (
    <DemoClockProvider>
      <ArchiveVersionProvider>
        <TravelerProvider>
          <PlayerProvider>
            <DriveProvider>
              <RouterProvider router={router} />
            </DriveProvider>
          </PlayerProvider>
        </TravelerProvider>
      </ArchiveVersionProvider>
    </DemoClockProvider>
  );
}
