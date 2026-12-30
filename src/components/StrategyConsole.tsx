
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, { useState } from 'react';
import './StrategyConsole.css';
import { AnalysisState, StrategyInjectionStatus } from '../types';

interface StrategyConsoleProps {
  systemPrompt: string | null;
  latestTurnContext: string | null;
  strategy: string | null;
  strategyPrompt: string | null;
  strategyState: AnalysisState;
  injectionStatus: StrategyInjectionStatus;
  turnNumber: number | null;
  lastImage: string | null;
  onRetryAnalysis?: () => void;
}

const StrategyConsole: React.FC<StrategyConsoleProps> = ({ 
  systemPrompt, latestTurnContext, strategy, strategyPrompt, strategyState, injectionStatus, turnNumber, lastImage, onRetryAnalysis 
}) => {
  const [activeTab, setActiveTab] = useState<'strategy' | 'context' | 'image'>('strategy');
  const [showPrompt, setShowPrompt] = useState(false);

  const statusMap: Record<AnalysisState, string> = {
    idle: "Kutilmoqda.",
    waiting_opponent: "Raqib yurishi kutilmoqda...",
    pending: 'Taxta tahlil qilinmoqda...',
    ready: 'Tahlil tayyor.',
    error: 'Tahlil amalga oshmadi.'
  };

  const injectionStatusMap: Record<StrategyInjectionStatus, string> = {
    none: '',
    queued: 'Keyingi foydalanuvchi navbati uchun navbatda...',
    sent: 'Faol sessiyaga yuborildi.'
  };

  return (
    <div className="strategy-console">
        <div className="console-header">
          <h3>Strategiya konsoli</h3>
        </div>
        
        <div className="console-tabs">
          <button 
            className={`tab-btn ${activeTab === 'strategy' ? 'active' : ''}`}
            onClick={() => setActiveTab('strategy')}>
            Strategiya
          </button>
          <button 
            className={`tab-btn ${activeTab === 'context' ? 'active' : ''}`}
            onClick={() => setActiveTab('context')}>
            Kontekst
          </button>
          <button 
            className={`tab-btn ${activeTab === 'image' ? 'active' : ''}`}
            onClick={() => setActiveTab('image')}
            disabled={!lastImage}>
            Rasm
          </button>
        </div>
        
        <div className="console-body">
           {activeTab === 'strategy' && (
            <div className="console-section">
              <div className={`status-text ${strategyState}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><strong>Holat:</strong> {statusMap[strategyState]}</span>
                    {turnNumber !== null && <span style={{ opacity: 0.7 }}>{turnNumber}-yurish</span>}
                </div>
                {injectionStatus !== 'none' && (
                  <div className={`injection-status ${injectionStatus}`}>
                     {injectionStatusMap[injectionStatus]}
                  </div>
                )}
              </div>
              
              {strategyState === 'error' && onRetryAnalysis && (
                  <button className="retry-analysis-btn" onClick={onRetryAnalysis} title="Strategik tahlilni qayta urinish">
                    <span className="material-symbols-outlined" style={{ fontSize: '18px', verticalAlign: 'text-bottom', marginRight: '4px' }}>refresh</span>
                    Tahlilni qayta urinish
                  </button>
              )}

              <div style={{display: 'flex', justifyContent: 'flex-end', marginBottom: '0.5rem', marginTop: '0.5rem'}}>
                <button 
                   style={{
                       background: 'none', 
                       border: '1px solid #444', 
                       color: '#888', 
                       padding: '2px 8px', 
                       borderRadius: '4px', 
                       fontSize: '0.75rem',
                       cursor: 'pointer'
                   }}
                   onClick={() => setShowPrompt(!showPrompt)}
                >
                   {showPrompt ? 'Natijani ko‘rsatish' : 'Promptni ko‘rsatish'}
                </button>
              </div>
              {showPrompt ? (
                  <>
                    <h4 style={{marginBottom: '0.5rem'}}>Maslahatchi tizim prompti</h4>
                    <pre>{strategyPrompt || 'Hali prompt yaratilmagan.'}</pre>
                  </>
              ) : (
                  <pre>{strategy || 'Tahlil kutilmoqda...'}</pre>
              )}
            </div>
          )}
          {activeTab === 'context' && (
            <>
              <div className="console-section">
                <h4>Tizim prompti</h4>
                <pre>{systemPrompt || 'Faol suhbat yo‘q.'}</pre>
              </div>
              <div className="console-section">
                <h4>So‘nggi navbat konteksti</h4>
                <pre>{latestTurnContext || '...'}</pre>
              </div>
            </>
          )}
          {activeTab === 'image' && (
            <div className="image-section">
              {lastImage ? (
                <img src={lastImage} alt="Modelga yuborilgan oxirgi taxta holati" />
              ) : (
                <p>Hali rasm olinmagan.</p>
              )}
            </div>
          )}
        </div>
    </div>
  );
};

export default StrategyConsole;
