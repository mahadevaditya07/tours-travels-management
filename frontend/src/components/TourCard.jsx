import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { updateTour } from "../services/api";
import { useToast } from "../context/ToastContext";

export default function TourCard({ tour }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [editing, setEditing] = useState(false);
  const [localPrice, setLocalPrice] = useState(tour.pricePerPerson ?? tour.price);
  const [inputPrice, setInputPrice] = useState(tour.pricePerPerson ?? tour.price);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const displayedPrice = tour.pricePerPerson ?? tour.price;
    setLocalPrice(displayedPrice);
    setInputPrice(displayedPrice);
  }, [tour.price, tour.pricePerPerson, tour.id, tour._id]);

  const onSavePrice = async () => {
    const value = Number(inputPrice);
    if (!Number.isFinite(value) || value <= 0) return alert('Enter a valid price.');
    try {
      setSaving(true);
      // attempt backend update
      try {
        await updateTour(tour.id || tour._id, { pricePerPerson: value });
        toast?.showToast('Per-person tour price updated', { type: 'success' });
      } catch (e) {
        toast?.showToast('Saved locally — backend failed', { type: 'error' });
      }
      setLocalPrice(value);
      setEditing(false);
    } finally { setSaving(false); }
  };

  return (
    <article className="tour-card card fade-up">
      <div className="tour-image-wrap">
        <img src={tour.image} alt={tour.title} />
        <span className="tour-category">{tour.category}</span>
        <span className="tour-rating">★ {tour.rating}</span>
      </div>
      <div className="tour-content">
        <p className="tour-location">{tour.destination}</p>
        <h3>{tour.title}</h3>
        <p className="muted tour-desc">{tour.description}</p>
        <div className="tour-meta">
          <span>◷ {tour.duration}</span>
          <strong>
            ₹{(localPrice || 0).toLocaleString("en-IN")}
          </strong>
        </div>
        {tour.vehicle && (
          <div className="tour-vehicle">🚗 {tour.vehicle}</div>
        )}

        {isAdmin && (
          <div className="tour-admin-actions">
            {editing ? (
              <>
                <input type="number" value={inputPrice} onChange={e=>setInputPrice(e.target.value)} aria-label="Tour price" />
                <button className="btn btn-primary" onClick={onSavePrice} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
                <button className="btn" onClick={()=>{ setEditing(false); setInputPrice(localPrice); }}>Cancel</button>
              </>
            ) : (
              <button className="btn btn-outline" onClick={()=>setEditing(true)}>Edit price</button>
            )}
          </div>
        )}

        <Link className="btn tour-btn" to={`/tours/${tour.id || tour._id}`}>View Details →</Link>
      </div>
    </article>
  );
}