export function OpenStreetMapCredit({ destination }: { destination?: { lat: number; lng: number } }) {
  const editUrl = destination
    ? `https://www.openstreetmap.org/edit#map=15/${destination.lat}/${destination.lng}`
    : "https://www.openstreetmap.org/fixthemap";
  return (
    <p className="venue-detail__attribution">
      Road estimates without live traffic ·
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
      <a href={editUrl} target="_blank" rel="noopener noreferrer">Fix the map</a>
    </p>
  );
}
