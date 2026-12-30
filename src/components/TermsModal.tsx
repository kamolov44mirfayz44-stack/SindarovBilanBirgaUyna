
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React from 'react';
import './TermsModal.css';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const TermsModal: React.FC<TermsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="terms-modal-overlay" onClick={onClose}>
      <div className="terms-modal-content" onClick={e => e.stopPropagation()}>
        <div className="terms-modal-header">
          <h3>Shartlar va maxfiylik</h3>
          <button onClick={onClose} className="close-button" aria-label="Yopish">&times;</button>
        </div>
        <div className="terms-modal-body">
          <p>
            Live API bilan muloqotlaringiz yozuvlari va siz ulashadigan kontent <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Gemini API Qo‘shimcha Shartlari</a>ga muvofiq qayta ishlanadi. Boshqalarning maxfiyligini hurmat qiling va ularni yozib olish yoki jonli suhbatga qo‘shishdan oldin ruxsat so‘rang.
          </p>
        </div>
        <div className="terms-modal-footer">
          <button className="ok-btn" onClick={onClose}>Yopish</button>
        </div>
      </div>
    </div>
  );
};

export default TermsModal;
