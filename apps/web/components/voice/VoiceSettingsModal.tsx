'use client';

import { useEffect, useState } from 'react';
import { Mic, Sliders, Volume2, X } from 'lucide-react';
import { useVoiceStore } from '@/stores/useVoiceStore';
import { useVoice } from './VoiceProvider';

export function VoiceSettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { applyAudioDevices } = useVoice();
  const {
    selectedInputId,
    selectedOutputId,
    echoCancellation,
    noiseSuppression,
    autoGainControl,
    micLevel,
    setAudioConfig,
  } = useVoiceStore();

  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [supportsSinkId, setSupportsSinkId] = useState(false);

  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    setSupportsSinkId('setSinkId' in HTMLMediaElement.prototype);
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        setInputs(devices.filter((d) => d.kind === 'audioinput'));
        setOutputs(devices.filter((d) => d.kind === 'audiooutput'));
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async () => {
    await applyAudioDevices();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Voice Audio Settings"
      onClick={onClose}
    >
      <div
        className="arcade-card p-6 w-full sm:max-w-md rounded-t-container sm:rounded-card space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-arcade-text flex items-center gap-2">
            <Sliders className="w-5 h-5 text-arcade-orange" />
            <span>Voice &amp; Audio Settings</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio settings"
            className="p-2 rounded-btn hover:bg-arcade-surface-hover text-arcade-text-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Microphone Input */}
        <div className="space-y-1.5">
          <label htmlFor="voice-mic-select" className="text-xs font-semibold text-arcade-text-secondary flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5 text-arcade-lime" />
            <span>Microphone Input</span>
          </label>
          <select
            id="voice-mic-select"
            value={selectedInputId}
            onChange={(e) => setAudioConfig({ selectedInputId: e.target.value })}
            className="arcade-input w-full text-sm"
          >
            <option value="">System Default Microphone</option>
            {inputs.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Microphone ${i + 1}`}
              </option>
            ))}
          </select>
        </div>

        {/* Speaker Output (where supported) */}
        <div className="space-y-1.5">
          <label htmlFor="voice-speaker-select" className="text-xs font-semibold text-arcade-text-secondary flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-arcade-purple" />
            <span>Speaker Output</span>
          </label>
          {supportsSinkId && outputs.length > 0 ? (
            <select
              id="voice-speaker-select"
              value={selectedOutputId}
              onChange={(e) => setAudioConfig({ selectedOutputId: e.target.value })}
              className="arcade-input w-full text-sm"
            >
              <option value="">System Default Speaker</option>
              {outputs.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Speaker ${i + 1}`}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-arcade-text-muted px-3 py-2.5 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
              Managed by your browser/OS default audio output.
            </p>
          )}
        </div>

        {/* Mic Test Level */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-arcade-text-secondary">
            <span>Microphone Level (Unmute to test)</span>
            <span className="font-mono text-arcade-lime">{micLevel}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-arcade-bg-secondary border border-arcade-border overflow-hidden">
            <div
              className="h-full bg-arcade-lime transition-all duration-100"
              style={{ width: `${micLevel}%` }}
            />
          </div>
        </div>

        {/* Processing Toggles */}
        <div className="space-y-2 pt-2 border-t border-arcade-divider text-xs font-medium text-arcade-text-secondary">
          <label className="flex items-center justify-between cursor-pointer py-1">
            <span>Echo Cancellation</span>
            <input
              type="checkbox"
              checked={echoCancellation}
              onChange={(e) => setAudioConfig({ echoCancellation: e.target.checked })}
              className="accent-arcade-orange"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer py-1">
            <span>Noise Suppression</span>
            <input
              type="checkbox"
              checked={noiseSuppression}
              onChange={(e) => setAudioConfig({ noiseSuppression: e.target.checked })}
              className="accent-arcade-orange"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer py-1">
            <span>Automatic Gain Control</span>
            <input
              type="checkbox"
              checked={autoGainControl}
              onChange={(e) => setAudioConfig({ autoGainControl: e.target.checked })}
              className="accent-arcade-orange"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="arcade-btn-secondary text-sm">
            Cancel
          </button>
          <button type="button" onClick={handleSave} className="arcade-btn-primary text-sm">
            Apply Audio
          </button>
        </div>
      </div>
    </div>
  );
}
