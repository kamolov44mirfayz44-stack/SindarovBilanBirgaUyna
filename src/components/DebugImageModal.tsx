
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, { useState } from 'react';
import './DebugImageModal.css';
import { AnalysisState } from '../types';

interface DebugImageModalProps {
  isOpen: boolean;
  systemPrompt: string | null;
  latestTurnContext: string | null;
  strategy: string | null;
  strategyState: AnalysisState;
  lastImage: string | null;
  onClose: () => void;
}

const DebugImageModal: React.FC<DebugImageModalProps> = ({ 
  isOpen, systemPrompt, latestTurnContext, strategy, strategyState, lastImage, onClose 
}) => {
  const [activeTab, setActiveTab] = useState<'context' | 'image' | 'strategy'>('context');

  if (!isOpen) return null;

  const statusMap: Record<AnalysisState, string> = {
    idle: "Kutilmoqda. Oqlarning yurishi kutilmoqda.",
    waiting_opponent: "Raqibning yurishi kutilmoqda...",
    pending: 'Tahlil davom etmoqda...',
    ready: 'Ma’lumot faol donaga yetkazildi.',
    error: 'Tahlilni olib bo‘lmadi.'
  };

  return (
    <div className="debug-modal-overlay" onClick={onClose}>
      <div className="debug-modal-content" onClick={e => e.stopPropagation()}>
        <div className="debug-modal-header">
          <h3>Suhbat konteksti</h3>
          <button onClick={onClose} className="close-button" aria-label="Yopish">&times;</button>
        </div>
        
        <div className="debug-modal-tabs">
          <button 
            className={`tab-btn ${activeTab === 'context' ? 'active' : ''}`}
            onClick={() => setActiveTab('context')}>
            Matn konteksti
          </button>
          <button 
            className={`tab-btn ${activeTab === 'strategy' ? 'active' : ''}`}
            onClick={() => setActiveTab('strategy')}>
            Strategiya
          </button>
          <button 
            className={`tab-btn ${activeTab === 'image' ? 'active' : ''}`}
            onClick={() => setActiveTab('image')}
            disabled={!lastImage}>
            So‘nggi yuborilgan rasm
          </button>
        </div>
        
        <div className="debug-modal-body">
          {activeTab === 'context' && (
            <>
              <div className="prompt-section">
                <h4>Tizim prompti</h4>
                <pre>{systemPrompt || 'Tizim prompti mavjud emas.'}</pre>
              </div>
              <div className="prompt-section">
                <h4>So‘nggi navbat konteksti</h4>
                <pre>{latestTurnContext || 'Kontekst mavjud emas. Avval biror dona bilan suhbat boshlang.'}</pre>
              </div>
            </>
          )}
           {activeTab === 'strategy' && (
            <div className="prompt-section">
              <h4>Strategik maslahatchi ma’lumoti</h4>
              <p className={`status-text ${strategyState}`}>
                <strong>Holat:</strong> {statusMap[strategyState]}
              </p>
              <pre>{strategy || 'Tahlil mavjud emas.'}</pre>
            </div>
          )}
          {activeTab === 'image' && (
            <div className="image-section">
              {lastImage ? (
                <img src={lastImage} alt="Modelga yuborilgan oxirgi taxta holati" />
              ) : (
                <p>Hali rasm yuborilmagan.</p>
              )}
            </div>
          )}
        </div>
        <div className="debug-modal-footer">
            <button className="ok-btn" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>
  );
};

export default DebugImageModal;
