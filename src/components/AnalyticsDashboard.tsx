import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { EventAnalyticsLog, DiscountCodeUsageLog, PageVisitLog } from '@/types/database';
import { toast } from 'sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { format, subDays, startOfDay, endOfDay } from 'date-fns';
import { CalendarIcon, Download, BarChart, Loader2, Frown, FileText, MousePointerClick } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';

interface EventAnalytics {
  event_id: string;
  event_name: string;
  total_views: number;
  total_ticket_clicks: number;
  total_discount_copies: number;
  total_shares: number;
}

interface PageAnalytics {
  page_path: string;
  total_visits: number;
  total_add_event_clicks: number;
  total_newsletter_signups: number;
}

const AnalyticsDashboard: React.FC = () => {
  const [eventAnalyticsData, setEventAnalyticsData] = useState<EventAnalytics[]>([]);
  const [pageAnalyticsData, setPageAnalyticsData] = useState<PageAnalytics[]>([]);
  const [searchTerms, setSearchTerms] = useState<{ term: string; count: number }[]>([]);
  const [deviceBreakdown, setDeviceBreakdown] = useState<{ label: string; count: number }[]>([]);
  const [referrerBreakdown, setReferrerBreakdown] = useState<{ label: string; count: number }[]>([]);
  const [utmSourceBreakdown, setUtmSourceBreakdown] = useState<{ label: string; count: number }[]>([]);
  const [sessionStats, setSessionStats] = useState<{ total: number; returning: number } | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingPages, setLoadingPages] = useState(true);
  const [startDate, setStartDate] = useState<Date | undefined>(subDays(new Date(), 30));
  const [endDate, setEndDate] = useState<Date | undefined>(new Date());
  const [timePeriod, setTimePeriod] = useState<string>('last_30_days');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const fetchEventAnalytics = useCallback(async () => {
    setLoadingEvents(true);
    let query = supabase
      .from('event_analytics_logs')
      .select(`
        event_id,
        log_type,
        logged_at,
        events (
          event_name
        )
      `);

    if (startDate) {
      query = query.gte('logged_at', format(startOfDay(startDate), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
    }
    if (endDate) {
      query = query.lte('logged_at', format(endOfDay(endDate), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
    }

    const { data: logs, error: logsError } = await query;

    if (logsError) {
      console.error('Error fetching event analytics logs:', logsError);
      toast.error('Failed to load event analytics data.');
      setLoadingEvents(false);
      return;
    }

    let discountQuery = supabase
      .from('discount_code_usage_logs')
      .select(`
        event_id,
        copied_at
      `);

    if (startDate) {
      discountQuery = discountQuery.gte('copied_at', format(startOfDay(startDate), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
    }
    if (endDate) {
      discountQuery = discountQuery.lte('copied_at', format(endOfDay(endDate), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
    }

    const { data: discountLogs, error: discountError } = await discountQuery;

    if (discountError) {
      console.error('Error fetching discount logs:', discountError);
      toast.error('Failed to load discount usage data.');
      setLoadingEvents(false);
      return;
    }

    const aggregatedData: { [key: string]: EventAnalytics } = {};

    // Supabase types the joined `events` relation as an array; at runtime it's a single row.
    (logs as unknown as EventAnalyticsLog[]).forEach((log) => {
      const eventId = log.event_id;
      const eventName = log.events?.event_name || 'Unknown Event';

      if (!aggregatedData[eventId]) {
        aggregatedData[eventId] = {
          event_id: eventId,
          event_name: eventName,
          total_views: 0,
          total_ticket_clicks: 0,
          total_discount_copies: 0,
          total_shares: 0,
        };
      }

      if (log.log_type === 'view') {
        aggregatedData[eventId].total_views++;
      } else if (log.log_type === 'ticket_click') {
        aggregatedData[eventId].total_ticket_clicks++;
      } else if (['share', 'copy_event_link', 'copy_event_caption', 'copy_organiser_caption'].includes(log.log_type)) {
        aggregatedData[eventId].total_shares++;
      }
    });

    discountLogs.forEach((log: DiscountCodeUsageLog) => {
      const eventId = log.event_id;
      if (aggregatedData[eventId]) {
        aggregatedData[eventId].total_discount_copies++;
      } else {
        aggregatedData[eventId] = {
          event_id: eventId,
          event_name: 'Unknown Event (Discount Only)',
          total_views: 0,
          total_ticket_clicks: 0,
          total_discount_copies: 1,
          total_shares: 0,
        };
      }
    });

    let finalData = Object.values(aggregatedData);

    if (searchTerm) {
      const lowerCaseSearchTerm = searchTerm.toLowerCase();
      finalData = finalData.filter(item =>
        item.event_name.toLowerCase().includes(lowerCaseSearchTerm) ||
        item.event_id.toLowerCase().includes(lowerCaseSearchTerm)
      );
    }

    setEventAnalyticsData(finalData.sort((a, b) => b.total_views - a.total_views));
    setLoadingEvents(false);
  }, [startDate, endDate, searchTerm]);

  const fetchPageAnalytics = useCallback(async () => {
    setLoadingPages(true);
    let query = supabase
      .from('page_visit_logs')
      .select('*');

    if (startDate) {
      query = query.gte('logged_at', format(startOfDay(startDate), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
    }
    if (endDate) {
      query = query.lte('logged_at', format(endOfDay(endDate), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
    }

    const { data: logs, error: logsError } = await query;

    if (logsError) {
      console.error('Error fetching page analytics logs:', logsError);
      toast.error('Failed to load page analytics data.');
      setLoadingPages(false);
      return;
    }

    const aggregatedData: { [key: string]: PageAnalytics } = {};
    const searchTermCounts: { [key: string]: number } = {};

    const deviceCounts: { [key: string]: number } = {};
    const referrerCounts: { [key: string]: number } = {};
    const utmCounts: { [key: string]: number } = {};
    const sessionCounts: { [key: string]: number } = {};

    logs.forEach((log: PageVisitLog) => {
      const pagePath = log.page_path as string;

      // Enriched breakdowns (present only after migration 0016 is applied).
      const row = log as unknown as { device_type?: string; referrer?: string; utm_source?: string };
      if (row.device_type) deviceCounts[row.device_type] = (deviceCounts[row.device_type] || 0) + 1;
      if (row.referrer) referrerCounts[row.referrer] = (referrerCounts[row.referrer] || 0) + 1;
      if (row.utm_source) utmCounts[row.utm_source] = (utmCounts[row.utm_source] || 0) + 1;
      const sid = (log as unknown as { session_id?: string }).session_id;
      if (sid) sessionCounts[sid] = (sessionCounts[sid] || 0) + 1;

      if (log.action_type?.startsWith('search:')) {
        const term = log.action_type.slice('search:'.length).trim().toLowerCase();
        if (term) searchTermCounts[term] = (searchTermCounts[term] || 0) + 1;
        return;
      }

      if (!aggregatedData[pagePath]) {
        aggregatedData[pagePath] = {
          page_path: pagePath,
          total_visits: 0,
          total_add_event_clicks: 0,
          total_newsletter_signups: 0,
        };
      }

      if (log.action_type === 'visit' || log.action_type?.startsWith('visit:')) {
        aggregatedData[pagePath].total_visits++;
      } else if (log.action_type === 'click_add_event_button') {
        aggregatedData[pagePath].total_add_event_clicks++;
      } else if (log.action_type === 'newsletter_signup') {
        aggregatedData[pagePath].total_newsletter_signups++;
      }
    });

    setSearchTerms(
      Object.entries(searchTermCounts)
        .map(([term, count]) => ({ term, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
    );
    setDeviceBreakdown(
      Object.entries(deviceCounts)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count),
    );
    setReferrerBreakdown(
      Object.entries(referrerCounts)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15),
    );
    setUtmSourceBreakdown(
      Object.entries(utmCounts)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count),
    );
    const sessionKeys = Object.keys(sessionCounts);
    if (sessionKeys.length > 0) {
      setSessionStats({
        total: sessionKeys.length,
        returning: sessionKeys.filter((k) => sessionCounts[k] > 1).length,
      });
    } else {
      setSessionStats(null);
    }

    let finalData = Object.values(aggregatedData);

    if (searchTerm) {
      const lowerCaseSearchTerm = searchTerm.toLowerCase();
      finalData = finalData.filter(item =>
        item.page_path.toLowerCase().includes(lowerCaseSearchTerm)
      );
    }

    setPageAnalyticsData(finalData.sort((a, b) => b.total_visits - a.total_visits));
    setLoadingPages(false);
  }, [startDate, endDate, searchTerm]);

  useEffect(() => {
    fetchEventAnalytics();
    fetchPageAnalytics();
  }, [fetchEventAnalytics, fetchPageAnalytics]);

  const handleTimePeriodChange = (value: string) => {
    setTimePeriod(value);
    const now = new Date();
    if (value === 'last_7_days') {
      setStartDate(subDays(now, 7));
      setEndDate(now);
    } else if (value === 'last_30_days') {
      setStartDate(subDays(now, 30));
      setEndDate(now);
    } else if (value === 'all_time') {
      setStartDate(undefined);
      setEndDate(undefined);
    } else if (value === 'custom') {
      if (!startDate || !endDate) {
        setStartDate(subDays(now, 7));
        setEndDate(now);
      }
    }
  };

  const handleExportCsv = () => {
    if (eventAnalyticsData.length === 0 && pageAnalyticsData.length === 0) {
      toast.info('No data to export.');
      return;
    }

    let csvContent = '';

    // Event Analytics
    if (eventAnalyticsData.length > 0) {
      const eventHeaders = ['Event ID', 'Event Name', 'Total Views', 'Total Ticket Clicks', 'Total Discount Copies', 'Total Shares'];
      const eventRows = eventAnalyticsData.map(row => [
        row.event_id,
        `"${row.event_name.replace(/"/g, '""')}"`,
        row.total_views,
        row.total_ticket_clicks,
        row.total_discount_copies,
        row.total_shares,
      ]);
      csvContent += 'Event Analytics\n';
      csvContent += [eventHeaders.join(','), ...eventRows.map(e => e.join(','))].join('\n');
      csvContent += '\n\n'; // Add some space between sections
    }

    // Page Analytics
    if (pageAnalyticsData.length > 0) {
      const pageHeaders = ['Page Path', 'Total Visits', 'Total Add Event Clicks', 'Total Newsletter Signups'];
      const pageRows = pageAnalyticsData.map(row => [
        `"${row.page_path.replace(/"/g, '""')}"`,
        row.total_visits,
        row.total_add_event_clicks,
        row.total_newsletter_signups,
      ]);
      csvContent += 'Page Analytics\n';
      csvContent += [pageHeaders.join(','), ...pageRows.map(e => e.join(','))].join('\n');
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    if (link.download !== undefined) {
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `soulflow_analytics_${format(new Date(), 'yyyyMMdd_HHmmss')}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success('Analytics data exported successfully!');
    } else {
      toast.error('Your browser does not support downloading files directly.');
    }
  };

  return (
    <div className="w-full">
      <h2 className="text-3xl font-bold text-foreground text-center mb-6 flex items-center justify-center">
        <BarChart className="mr-3 h-7 w-7 text-primary" /> Analytics Dashboard
      </h2>
      <p className="text-center text-muted-foreground mb-8">
        Gain insights into event and page engagement.
      </p>

      <div className="mb-6 p-4 bg-card rounded-lg shadow-md border border-border flex flex-col md:flex-row items-center gap-4">
        <div className="w-full md:w-1/3">
          <Select value={timePeriod} onValueChange={handleTimePeriodChange}>
            <SelectTrigger className="w-full focus-visible:ring-primary">
              <SelectValue placeholder="Select time period" />
            </SelectTrigger>
            <SelectContent className="">
              <SelectItem value="last_7_days">Last 7 Days</SelectItem>
              <SelectItem value="last_30_days">Last 30 Days</SelectItem>
              <SelectItem value="all_time">All Time</SelectItem>
              <SelectItem value="custom">Custom Range</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {timePeriod === 'custom' && (
          <div className="flex flex-col sm:flex-row gap-4 w-full md:w-2/3">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={'outline'}
                  className={cn(
                    'w-full justify-start text-left font-normal',
                    !startDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {startDate ? format(startDate, 'PPP') : 'Pick start date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={startDate}
                  onSelect={setStartDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={'outline'}
                  className={cn(
                    'w-full justify-start text-left font-normal',
                    !endDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {endDate ? format(endDate, 'PPP') : 'Pick end date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={endDate}
                  onSelect={setEndDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        )}
        <Input
          placeholder="Search events or pages..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full md:w-1/3 focus-visible:ring-primary"
        />
        <Button onClick={() => { fetchEventAnalytics(); fetchPageAnalytics(); }} className="w-full md:w-auto bg-primary hover:bg-primary/80 text-primary-foreground">
          {(loadingEvents || loadingPages) ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <BarChart className="mr-2 h-4 w-4" />}
          {(loadingEvents || loadingPages) ? 'Loading...' : 'Apply Filters'}
        </Button>
        <Button variant="outline" onClick={handleExportCsv} disabled={eventAnalyticsData.length === 0 && pageAnalyticsData.length === 0} className="w-full md:w-auto transition-all duration-300 ease-in-out transform hover:scale-105">
          <Download className="mr-2 h-4 w-4" /> Export CSV
        </Button>
      </div>

      {/* Event Analytics Section */}
      <h3 className="text-2xl font-bold text-foreground mb-4 flex items-center">
        <FileText className="mr-2 h-6 w-6 text-primary" /> Event Engagement
      </h3>
      {loadingEvents ? (
        <div className="flex flex-col items-center justify-center min-h-[200px] bg-secondary rounded-lg border border-border mb-8">
          <Loader2 className="h-10 w-10 text-primary animate-spin mb-4" />
          <p className="text-lg font-semibold text-foreground">Fetching event analytics...</p>
        </div>
      ) : eventAnalyticsData.length === 0 ? (
        <div className="p-6 bg-secondary rounded-lg border border-border text-center mb-8">
          <Frown className="h-10 w-10 text-muted-foreground mx-auto mb-4" />
          <p className="text-md font-semibold text-foreground">No event analytics data found for the selected period or search term.</p>
        </div>
      ) : (
        <div className="overflow-x-auto mb-8">
          <Table className="min-w-full bg-card border border-border rounded-lg shadow-lg">
            <TableHeader>
              <TableRow>
                <TableHead className="text-foreground">Event Name</TableHead>
                <TableHead className="text-foreground">Total Views</TableHead>
                <TableHead className="text-foreground">Ticket Clicks</TableHead>
                <TableHead className="text-foreground">Discount Copies</TableHead>
                <TableHead className="text-foreground">Shares / Link Copies</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {eventAnalyticsData.map((data) => (
                <TableRow key={data.event_id}>
                  <TableCell className="font-medium text-foreground">{data.event_name}</TableCell>
                  <TableCell className="text-foreground">{data.total_views}</TableCell>
                  <TableCell className="text-foreground">{data.total_ticket_clicks}</TableCell>
                  <TableCell className="text-foreground">{data.total_discount_copies}</TableCell>
                  <TableCell className="text-foreground">{data.total_shares}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Separator className="my-8" />

      {/* Page Analytics Section */}
      <h3 className="text-2xl font-bold text-foreground mb-4 flex items-center">
        <MousePointerClick className="mr-2 h-6 w-6 text-primary" /> Page & Link Clicks
      </h3>
      {loadingPages ? (
        <div className="flex flex-col items-center justify-center min-h-[200px] bg-secondary rounded-lg border border-border">
          <Loader2 className="h-10 w-10 text-primary animate-spin mb-4" />
          <p className="text-lg font-semibold text-foreground">Fetching page analytics...</p>
        </div>
      ) : pageAnalyticsData.length === 0 ? (
        <div className="p-6 bg-secondary rounded-lg border border-border text-center">
          <Frown className="h-10 w-10 text-muted-foreground mx-auto mb-4" />
          <p className="text-md font-semibold text-foreground">No page or link click analytics data found for the selected period or search term.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table className="min-w-full bg-card border border-border rounded-lg shadow-lg">
            <TableHeader>
              <TableRow>
                <TableHead className="text-foreground">Page Path</TableHead>
                <TableHead className="text-foreground">Total Visits</TableHead>
                <TableHead className="text-foreground">"Add Event" Clicks</TableHead>
                <TableHead className="text-foreground">Newsletter Signups</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageAnalyticsData.map((data) => (
                <TableRow key={data.page_path}>
                  <TableCell className="font-medium text-foreground">{data.page_path}</TableCell>
                  <TableCell className="text-foreground">{data.total_visits}</TableCell>
                  <TableCell className="text-foreground">{data.total_add_event_clicks}</TableCell>
                  <TableCell className="text-foreground">{data.total_newsletter_signups}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Separator className="my-8" />

      <h3 className="text-2xl font-bold text-foreground mb-4 flex items-center">
        <BarChart className="mr-2 h-6 w-6 text-primary" /> Top search terms
      </h3>
      {searchTerms.length === 0 ? (
        <div className="p-6 bg-secondary rounded-lg border border-border text-center">
          <p className="text-md font-semibold text-foreground">No search data yet.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table className="min-w-full bg-card border border-border rounded-lg shadow-lg">
            <TableHeader>
              <TableRow>
                <TableHead className="text-foreground">Search term</TableHead>
                <TableHead className="text-foreground">Searches</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {searchTerms.map((row) => (
                <TableRow key={row.term}>
                  <TableCell className="font-medium text-foreground">{row.term}</TableCell>
                  <TableCell className="text-foreground">{row.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {deviceBreakdown.length > 0 && (
        <>
          <Separator className="my-8" />
          <h3 className="text-2xl font-bold text-foreground mb-4 flex items-center">
            <BarChart className="mr-2 h-6 w-6 text-primary" /> Audience & sources
          </h3>
          <p className="text-sm text-muted-foreground mb-4">
            Available once migration 0016 is applied; otherwise these stay empty.
          </p>
          {sessionStats && (
            <div className="mb-4 text-sm text-foreground">
              Unique sessions: <strong>{sessionStats.total}</strong> · Returning (2+ visits): <strong>{sessionStats.returning}</strong>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <h4 className="font-semibold mb-2">Devices</h4>
              <Table className="min-w-full bg-card border border-border rounded-lg">
                <TableHeader><TableRow><TableHead>Device</TableHead><TableHead>Visits</TableHead></TableRow></TableHeader>
                <TableBody>
                  {deviceBreakdown.map((r) => (
                    <TableRow key={r.label}><TableCell>{r.label}</TableCell><TableCell>{r.count}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div>
              <h4 className="font-semibold mb-2">Top referrers</h4>
              <Table className="min-w-full bg-card border border-border rounded-lg">
                <TableHeader><TableRow><TableHead>Source</TableHead><TableHead>Visits</TableHead></TableRow></TableHeader>
                <TableBody>
                  {referrerBreakdown.map((r) => (
                    <TableRow key={r.label}><TableCell>{r.label}</TableCell><TableCell>{r.count}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div>
              <h4 className="font-semibold mb-2">UTM sources</h4>
              <Table className="min-w-full bg-card border border-border rounded-lg">
                <TableHeader><TableRow><TableHead>Campaign source</TableHead><TableHead>Visits</TableHead></TableRow></TableHeader>
                <TableBody>
                  {utmSourceBreakdown.map((r) => (
                    <TableRow key={r.label}><TableCell>{r.label}</TableCell><TableCell>{r.count}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AnalyticsDashboard;