'use client';

import { useEffect, useState } from 'react';
import { defaultNavigation, loadNavigation } from '@/lib/workspaceNavigation';
import type { AdminView, AdminPackageRow } from '../types';
import { exportToCsv } from '../utils/exportCsv';
import { exportToPdf } from '../utils/exportPdf';

interface AdminHeaderProps {
  activeView: AdminView;
  setActiveView: (view: AdminView) => void;
  packages: AdminPackageRow[];
  filteredPackages: AdminPackageRow[];
}

export default function AdminHeader({
  activeView,
  setActiveView,
  packages,
  filteredPackages,
}: AdminHeaderProps) {
  const [navigation,setNavigation] = useState(defaultNavigation);
  useEffect(() => { let alive=true; void loadNavigation().then(r=>{if(alive)setNavigation(r.items)}).catch(()=>{}); return ()=>{alive=false}; }, []);
  const pendingCount = packages.filter(
    (p) => p.status === 'Pending'
  ).length;

  // Count all unattended mail reports
  const unattendedPackages = packages.filter(
    (p) =>
      p.is_unattended === true ||
      String(p.status) === 'Unattended'
  );

  // Count reports that still require review
  const awaitingReviewCount = unattendedPackages.filter(
    (p) =>
      (p.review_status || 'Awaiting Review') ===
      'Awaiting Review'
  ).length;

  return (
    <div className="bg-white p-6 rounded-xl shadow border border-gray-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">

      <div>
        <h1 className="text-2xl font-extrabold text-gray-900">
          Mailroom Manager Console
        </h1>

        <p className="text-sm font-semibold text-gray-600">
          Full database control • {packages.length} total packages
          ({pendingCount} pending)
        </p>

        {/* Unattended Mail Alert */}
        {awaitingReviewCount > 0 && (
          <button
            type="button"
            onClick={() => setActiveView('unattended')}
            className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 hover:bg-amber-100"
          >
            ⚠ {awaitingReviewCount} unattended mail{' '}
            {awaitingReviewCount === 1 ? 'report' : 'reports'}{' '}
            awaiting review
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">

        {navigation.filter(item=>item.visible).map(item=>item.key.startsWith('page_') ? <a key={item.key} href={`/workspace-page/${item.key}`} className="px-4 py-2.5 rounded-lg font-bold text-sm bg-gray-100 text-gray-800">{item.label}</a> : (
          <button key={item.key} type="button" onClick={()=>setActiveView(item.key as AdminView)} className={`px-4 py-2.5 rounded-lg font-bold text-sm ${activeView===item.key?'bg-blue-700 text-white':'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}>{item.label}{item.key==='unattended'&&awaitingReviewCount>0?` (${awaitingReviewCount})`:''}</button>
        ))}
        <a href="/workspace-builder" className="px-4 py-2.5 rounded-lg font-bold text-sm bg-gray-100 text-gray-800">Workspace Builder</a>
        {/* Form Configuration */}
        <button
          type="button"
          onClick={() => window.location.assign('/studio-preview')}
          className={`px-4 py-2.5 rounded-lg font-bold text-sm ${
            activeView === 'form-config'
              ? 'bg-slate-700 text-white'
              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
          }`}
        >
          Form Studio
        </button>

        {/* CSV Export */}
        <button
          type="button"
          onClick={() =>
            void exportToCsv(
              filteredPackages,
              'mailroom-filtered-export'
            )
          }
          className="px-4 py-2.5 rounded-lg font-bold text-sm bg-emerald-700 hover:bg-emerald-800 text-white"
        >
          Export Filtered CSV ({filteredPackages.length})
        </button>

        {/* PDF Export */}
        <button
          type="button"
          onClick={() =>
            void exportToPdf(
              filteredPackages,
              'Mailroom Filtered Report'
            )
          }
          className="px-4 py-2.5 rounded-lg font-bold text-sm bg-indigo-700 hover:bg-indigo-800 text-white"
        >
          Export PDF ({filteredPackages.length})
        </button>

      </div>
    </div>
  );
}
