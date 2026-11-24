import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';

export default function CameraSelfie({ preview, onChange, disabled = false, required = false, label = 'Attendance selfie' }) {
  const video = useRef(null), requestId = useRef(0), liveStream = useRef(null);
  const [stream, setStream] = useState(null), [opening, setOpening] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState('');
  function stop() {
    requestId.current += 1;
    liveStream.current?.getTracks().forEach(track => track.stop());
    liveStream.current = null;
    setStream(null); setReady(false); setOpening(false);
  }
  useEffect(() => {
    return () => { requestId.current += 1; liveStream.current?.getTracks().forEach(track => track.stop()); };
  }, []);
  useEffect(() => {
    if (!stream || !video.current) return;
    video.current.srcObject = stream;
    video.current.play().catch(() => setError('Camera preview could not start. Close the camera and retry.'));
  }, [stream]);
  useEffect(() => { if (disabled) stop(); }, [disabled]);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  async function open() {
    setError('');
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setError('Camera access requires HTTPS or localhost and a browser with camera support.'); return; }
    const id = ++requestId.current;
    setOpening(true); onChange(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 640 } } });
      if (id !== requestId.current) { media.getTracks().forEach(track => track.stop()); return; }
      liveStream.current = media; setStream(media); setOpening(false);
    } catch (e) {
      if (id !== requestId.current) return;
      setOpening(false);
      setError(['NotAllowedError', 'SecurityError'].includes(e.name) ? 'Camera permission is blocked. Allow camera access in your browser settings and retry.' : e.name === 'NotFoundError' ? 'No camera was found. Use a device with a camera.' : 'The camera is unavailable or in use. Close other camera apps and retry.');
    }
  }
  async function capture() {
    if (!video.current?.videoWidth || !ready) return;
    const id = requestId.current;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.current.videoWidth; canvas.height = video.current.videoHeight;
      canvas.getContext('2d').drawImage(video.current, 0, 0);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      if (id !== requestId.current) return;
      if (!blob) throw new Error('Capture failed');
      onChange(new File([blob], 'attendance-selfie.jpg', { type: 'image/jpeg' }));
      stop();
    } catch { setError('Could not capture the selfie. Please retry.'); }
  }
  return <div className="attendance-camera">
    <span className="field-label">{label}{required ? ' (required)' : ''}</span>
    {stream ? <><video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)} aria-label="Live selfie camera" /><div className="attendance-actions"><button type="button" className="button button-primary" disabled={disabled || !ready} onClick={capture}>Capture selfie</button><button type="button" className="button button-outline" onClick={stop}>Cancel camera</button></div></> : <>{preview && <img className="engineer-selfie-preview" src={preview} alt="Attendance selfie preview" />}<button type="button" className="button button-outline" disabled={disabled || opening} onClick={open}><Camera size={16} />{opening ? 'Opening camera…' : preview ? 'Retake selfie' : 'Take selfie'}</button>{opening && <button type="button" className="button button-outline" onClick={stop}>Cancel camera</button>}</>}
    {error && <p className="alert-error" role="alert">{error}</p>}
  </div>;
}
