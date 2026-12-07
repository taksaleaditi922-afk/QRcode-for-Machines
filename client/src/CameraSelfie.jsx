import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { cameraAccessHelp } from './camera-access.js';

export default function CameraSelfie({ preview, onChange, disabled = false, required = false, captureRef, label = 'Attendance selfie' }) {
  const video = useRef(null), requestId = useRef(0), liveStream = useRef(null);
  const [stream, setStream] = useState(null), [opening, setOpening] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState('');
  const accessHelp = cameraAccessHelp(window.location, globalThis.isSecureContext);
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
  useEffect(() => { if (disabled && !captureRef) stop(); }, [disabled, captureRef]);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  async function open() {
    setError('');
    if (!globalThis.isSecureContext) { setError('Your browser blocks the camera on this HTTP address. On the computer running this app, open the localhost link below. A phone needs a trusted HTTPS address.'); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setError('This browser does not support camera capture. Open this page in Chrome, Edge or Safari with camera access enabled.'); return; }
    const id = ++requestId.current;
    setOpening(true);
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
  async function captureFrame() {
    if (opening) throw new Error('Wait for the camera preview, then try again.');
    if (!liveStream.current) return null;
    if (!video.current?.videoWidth || !ready) throw new Error('Wait for the camera preview, then try again.');
    const id = requestId.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.current.videoWidth;
    canvas.height = video.current.videoHeight;
    canvas.getContext('2d').drawImage(video.current, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (id !== requestId.current || !blob) throw new Error('Could not capture the selfie. Open the camera and try again.');
    const file = new File([blob], 'attendance-selfie.jpg', { type: 'image/jpeg' });
    stop();
    return file;
  }
  useImperativeHandle(captureRef, () => ({ captureFrame }));
  async function capture() {
    try {
      const file = await captureFrame();
      if (file) onChange(file);
    } catch (error) { setError(error.message); }
  }
  return <div className="attendance-camera">
    <span className="field-label">{label}{required ? ' (required)' : ''}</span>
    {stream ? <><video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)} aria-label="Live selfie camera" /><div className="attendance-actions">{!captureRef && <button type="button" className="button button-primary" disabled={disabled || !ready} onClick={capture}>Capture selfie</button>}<button type="button" className="button button-outline" disabled={disabled} onClick={stop}>Cancel camera</button></div></> : <>{preview && <img className="engineer-selfie-preview" src={preview} alt="Attendance selfie preview" />}<button type="button" className="button button-outline" disabled={disabled || opening} onClick={open}><Camera size={16} />{opening ? 'Opening camera…' : captureRef ? 'Open camera' : preview ? 'Retake selfie' : 'Take selfie'}</button>{opening && <button type="button" className="button button-outline" disabled={disabled} onClick={stop}>Cancel camera</button>}</>}
    {error && <p className="alert-error" role="alert">{error}</p>}
    {accessHelp && <p className="info-note">Using the computer running this app? <a href={accessHelp.localUrl}>Open with camera access on localhost</a>. Sign in once on that address. For a phone over Wi-Fi, trusted HTTPS is required.</p>}
  </div>;
}
