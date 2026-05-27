import { getDashboardAnalytics } from '../services/dashboardService.js';

export async function analytics(req, res) {
  try {
    const data = await getDashboardAnalytics();
    res.json({ success: true, data });
  } catch (error) {
    console.error('dashboard.analytics', error);
    res.status(500).json({ success: false, message: error.message || 'No se pudieron cargar las métricas del dashboard' });
  }
}
