import React from 'react';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <h3>K.K. Wagh Agriculture &amp; Allied Colleges</h3>
          <p>
            A premier group of agricultural institutes under K.K. Wagh Education Society,
            committed to excellence in agricultural education, research and rural development since 2003.
          </p>
          <div className="footer-address">
            <strong>Campus Address</strong>
            Survey No. 240/1, Saraswati Nagar,<br />
            Amrutdham, Panchavati,<br />
            Nashik – 422003, Maharashtra, India
          </div>
        </div>

        <div className="footer-col">
          <h4>Affiliation &amp; Recognition</h4>
          <ul>
            <li>Affiliated to Mahatma Phule Krishi Vidyapeeth (MPKV), Rahuri</li>
            <li>Approved by Maharashtra Council of Agricultural Education &amp; Research (MCAER), Pune</li>
            <li>Part of K.K. Wagh Education Society (Est. 1970)</li>
          </ul>
          <div className="footer-certs">
            <span className="cert-badge">MPKV Affiliated</span>
            <span className="cert-badge">MCAER Approved</span>
            <span className="cert-badge">NAAC A+</span>
          </div>
        </div>

        <div className="footer-col">
          <h4>Colleges under the Group</h4>
          <ul>
            <li>College of Agricultural Engineering &amp; Technology</li>
            <li>College of Agriculture</li>
            <li>College of Agricultural Biotechnology</li>
            <li>College of Food Technology</li>
            <li>College of Agriculture Business Management</li>
            <li>College of Horticulture</li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        © {new Date().getFullYear()} K.K. Wagh Education Society · All rights reserved · Designed &amp; Developed by CTS Solutions
      </div>
    </footer>
  );
}
