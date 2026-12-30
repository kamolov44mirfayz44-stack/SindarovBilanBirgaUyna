
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React from 'react';
import { useSettings } from '../contexts/SettingsContext';
import './SettingsModal.css';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveGameData: () => void;
  onLoadGameData: () => void;
  imagePromptTemplate: string;
  onImagePromptTemplateChange: (newTemplate: string) => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({ 
  isOpen, 
  onClose, 
  onSaveGameData, 
  onLoadGameData,
  imagePromptTemplate,
  onImagePromptTemplateChange
}) => {
  if (!isOpen) return null;

  const { 
    orbBaseDelay,
    setOrbBaseDelay,
    orbWordDelay,
    setOrbWordDelay,
    proactiveGreeting,
    setProactiveGreeting,
    proactiveGreetingTimeout,
    setProactiveGreetingTimeout,
    useStrategicAdvisor,
    setUseStrategicAdvisor,
    sendBoardImage,
    setSendBoardImage,
    handoffDelay,
    setHandoffDelay,
  } = useSettings();
  
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Sozlamalar</h2>
          <button onClick={onClose} className="close-button" aria-label="Sozlamalarni yopish">&times;</button>
        </div>
        <div className="modal-body">
          <div className="setting-item-group">
            <h3>Sun’iy intellekt strategiyasi</h3>
            <div className="setting-item">
              <label htmlFor="strategic-advisor-toggle">Strategik maslahatchini yoqish</label>
              <label className="switch">
                <input
                  id="strategic-advisor-toggle"
                  type="checkbox"
                  checked={useStrategicAdvisor}
                  onChange={(e) => setUseStrategicAdvisor(e.target.checked)}
                />
                <span className="slider round"></span>
              </label>
            </div>
            <p>Taxtani orqa fonda tahlil qilish va donalaringizga strategik maslahat berish uchun Gemini 2.5 Flash modelidan foydalanadi. Bu yanada aqlli va foydali suhbatlarga yordam beradi.</p>
          </div>
          <div className="setting-item-group">
            <h3>Modelga yuboriladigan ma’lumotlar</h3>
            <div className="setting-item">
              <label htmlFor="send-board-image-toggle">Taxta rasmini yuborish</label>
              <label className="switch">
                <input
                  id="send-board-image-toggle"
                  type="checkbox"
                  checked={sendBoardImage}
                  onChange={(e) => setSendBoardImage(e.target.checked)}
                />
                <span className="slider round"></span>
              </label>
            </div>
            <p>Yoqilgan bo‘lsa, har bir yurish boshida taxta tasviri modelga yuboriladi. O‘chirish kechikishni kamaytirishi va token sarfini tejashi mumkin (faqat matnli ma’lumotlarga tayaniladi).</p>
          </div>
          <div className="setting-item-group">
            <h3>Suhbat oqimi</h3>
            <div className="setting-item">
              <label htmlFor="proactive-greeting-toggle">Avtomatik salomlashish</label>
              <label className="switch">
                <input
                  id="proactive-greeting-toggle"
                  type="checkbox"
                  checked={proactiveGreeting}
                  onChange={(e) => setProactiveGreeting(e.target.checked)}
                />
                <span className="slider round"></span>
              </label>
            </div>
            <p>Yoqilgan bo‘lsa, dona birinchi bo‘lib gapiradi. O‘chirilgan bo‘lsa, suhbatni boshlash uchun siz birinchi gapirishingiz kerak.</p>
            {proactiveGreeting && (
              <div className="setting-item slider-item" style={{ marginTop: '1rem' }}>
                <label htmlFor="proactive-greeting-timeout">Avtomatik salomlashish kutish vaqti</label>
                <div className="slider-wrapper">
                  <input
                    id="proactive-greeting-timeout"
                    type="range"
                    min="500"
                    max="10000"
                    step="100"
                    value={proactiveGreetingTimeout}
                    onChange={(e) => setProactiveGreetingTimeout(Number(e.target.value))}
                  />
                  <span>{proactiveGreetingTimeout}ms</span>
                </div>
                <p style={{marginTop: '0.5rem', marginBottom: 0}}>Mikrofonni yoqishdan oldin modelning birinchi javobini kutish uchun maksimal vaqt.</p>
              </div>
            )}
            <div className="setting-item slider-item" style={{ marginTop: '1rem' }}>
              <label htmlFor="handoff-delay">Suhbatni o‘tkazish kechikishi</label>
              <div className="slider-wrapper">
                <input
                  id="handoff-delay"
                  type="range"
                  min="0"
                  max="2000"
                  step="100"
                  value={handoffDelay}
                  onChange={(e) => setHandoffDelay(Number(e.target.value))}
                />
                <span>{handoffDelay}ms</span>
              </div>
              <p style={{marginTop: '0.5rem', marginBottom: 0}}>Nutq tugagandan so‘ng boshqa donaga o‘tishdan oldingi qo‘shimcha kutish vaqti.</p>
            </div>
          </div>
          <div className="setting-item-group">
            <h3>O‘yin ma’lumotlari</h3>
            <p>Yaratilgan rasmlar va maxsus xarakterlarni faylga saqlang yoki o‘yinga qayta yuklang.</p>
            <div className="button-group">
              <button onClick={onSaveGameData}>Ma’lumotlarni saqlash</button>
              <button onClick={onLoadGameData}>Ma’lumotlarni yuklash</button>
            </div>
          </div>
          
          <div className="setting-item-group">
            <h3>Ko‘rsatkich animatsiyasi</h3>
            <div className="setting-item slider-item">
              <label htmlFor="orb-base-delay">Transkripsiya boshlang‘ich kechikishi</label>
              <div className="slider-wrapper">
                <input
                  id="orb-base-delay"
                  type="range"
                  min="0"
                  max="1000"
                  value={orbBaseDelay}
                  onChange={(e) => setOrbBaseDelay(Number(e.target.value))}
                />
                <span>{orbBaseDelay}ms</span>
              </div>
            </div>
            <div className="setting-item slider-item">
              <label htmlFor="orb-word-delay">Har bir so‘z kechikishi</label>
              <div className="slider-wrapper">
                <input
                  id="orb-word-delay"
                  type="range"
                  min="0"
                  max="600"
                  value={orbWordDelay}
                  onChange={(e) => setOrbWordDelay(Number(e.target.value))}
                />
                <span>{orbWordDelay}ms</span>
              </div>
            </div>
          </div>

          <div className="setting-item-group">
            <h3>Rasm yaratish</h3>
            <p>Dona portretlari uchun promptni sozlang. Quyidagi belgilardan foydalaning: <code>{'{name}'}</code>, <code>{'{type}'}</code>, <code>{'{color}'}</code> va <code>{'{description}'}</code>.</p>
            <textarea
              className="prompt-template-textarea"
              rows={5}
              value={imagePromptTemplate}
              onChange={(e) => onImagePromptTemplateChange(e.target.value)}
              aria-label="Rasm yaratish prompt shabloni"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
