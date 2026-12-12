"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Month = { month: string; total: number };

// Gráficos da demonstração, carregados sob demanda (recharts fica fora do JavaScript inicial da página).
export function AttendanceArea({ data }: { data: Month[] }) {
  return <ResponsiveContainer width="100%" height="100%"><AreaChart data={data}><CartesianGrid vertical={false} stroke="#e4e5dc" /><XAxis dataKey="month" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} width={32} /><Tooltip formatter={(v) => [v, "Presenças"]} /><Area isAnimationActive={false} type="monotone" dataKey="total" stroke="#258C78" fill="#8DDAB955" strokeWidth={2} /></AreaChart></ResponsiveContainer>;
}

export function AttendanceBars({ data }: { data: Month[] }) {
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid vertical={false} stroke="#e4e5dc" /><XAxis dataKey="month" /><YAxis /><Tooltip /><Bar isAnimationActive={false} dataKey="total" fill="#258C78" name="Presenças" /></BarChart></ResponsiveContainer>;
}
