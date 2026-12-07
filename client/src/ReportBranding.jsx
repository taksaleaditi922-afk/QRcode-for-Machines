import BrandLogo from './BrandLogo.jsx';
import distributorLogos from './service-report-distributors.png';
import './report-branding.css';

export const reportHotline = '+91 7738 600 222';

export function ReportLetterhead() {
  return <header className="report-letterhead">
    <BrandLogo />
    <div><strong>Ve R Mobility Solutions Pvt Ltd</strong><br />
      Ve R House, Building No A2/42, Pushpanjali Residency,<br />
      Owale, G B Road, Thane, Maharashtra, India – 400 615.<br />
      <b>Hotline No: {reportHotline}</b><br />
      info@vermobility.com <span aria-hidden="true">|</span> www.vermobility.com
    </div>
  </header>;
}

export function ReportFooter() {
  return <footer className="report-distributor-footer">
    <strong>Authorised Distributor:</strong>
    <img src={distributorLogos} alt="SICAM, Tecnotest, Werther, Bosch, Ve Mobis, Kärcher, Stanley Black & Decker, DeWalt, Yato" />
    <div>AUTOMOTIVE SERVICE SOLUTIONS</div>
  </footer>;
}
