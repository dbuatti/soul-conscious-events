import React, { lazy, Suspense, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { format, parseISO, isSameDay } from 'date-fns';
import { MapPin, Calendar, Clock, DollarSign, LinkIcon, Info, User, Edit, Trash2, Copy, Repeat, X, CalendarPlus, ChevronDown, Check, Navigation } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { getBookingTarget } from '@/utils/booking';
import { useSession } from '@/components/SessionContextProvider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerClose,
} from '@/components/ui/drawer';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Event } from '@/types/event';
import BookmarkButton from '@/components/BookmarkButton';
import { formatPriceShort, getGoogleCalendarUrl, downloadIcalFile, getBaseEventId } from '@/utils/event-utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { openInMaps } from '@/lib/utils';
import EventCardFallback from '@/components/EventCardFallback';
import { ResilientImage } from '@/components/v2/ResilientImage';
import ShareEventButton from '@/components/ShareEventButton';

// Leaflet is heavy and only needed when an event with coordinates is shown.
const LeafletMap = lazy(() => import('@/components/v2/LeafletMap'));

interface EventDetailDialogProps {
  event: Event | null;
  isOpen: boolean;
  onClose: () => void;
}

const EventDetailDialog: React.FC<EventDetailDialogProps> = ({ event: listEvent, isOpen, onClose }) => {
  const navigate = useNavigate();
  const { user, isAdmin } = useSession();
  const isMobile = useIsMobile();
  // List cards use a reduced field set, so fetch the full row on open to get
  // details (description, address, schedule, discount code) the cards omit.
  const [event, setEvent] = useState<Event | null>(listEvent);

  useEffect(() => {
    if (listEvent) setEvent((current) => (current?.id === listEvent.id ? current : listEvent));
  }, [listEvent]);

  useEffect(() => {
    if (!isOpen || !listEvent) return;
    (async () => {
      const baseId = getBaseEventId(listEvent.id);
      const { data, error } = await supabase.from('events').select('*').eq('id', baseId).maybeSingle();
      if (error) {
        console.error('Error fetching event details:', error);
        return;
      }
      if (data) {
        // Keep the clicked date for recurring instances, but take every other
        // field (including description) from the full row.
        setEvent({ ...(data as Event), ...(listEvent.id !== baseId ? { id: listEvent.id, event_date: listEvent.event_date } : {}) });
      }
      const { error: logError } = await supabase.from('event_analytics_logs').insert([{
        event_id: baseId,
        user_id: user?.id || null,
        log_type: 'view',
      }]);
      if (logError) console.error('Error logging dialog view:', logError);
    })();
  }, [isOpen, listEvent, user?.id]);

  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleDelete = async () => {
    if (!event) return;
    const baseId = getBaseEventId(event.id);
    const { error } = await supabase.from('events').update({ is_deleted: true }).eq('id', baseId);
    if (error) {
      toast.error('Failed to move event to trash.');
    } else {
      toast.success('Event moved to trash successfully!');
      onClose();
      window.location.reload();
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      toast.success('Discount code copied!');
      setTimeout(() => setCopiedCode(false), 2000);
      await supabase.from('discount_code_usage_logs').insert([{
        event_id: getBaseEventId(event?.id ?? ''),
        user_id: user?.id || null,
        copied_at: new Date().toISOString(),
      }]);
    } catch (err) {
      toast.error('Failed to copy code.');
    }
  };

  const handleCopyAddress = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!event?.full_address) return;
    try {
      await navigator.clipboard.writeText(event.full_address);
      setCopiedAddress(true);
      toast.success('Address copied!');
      setTimeout(() => setCopiedAddress(false), 2000);
    } catch (err) {
      toast.error('Failed to copy address.');
    }
  };

  if (!isOpen || !event) return null;

  const startDate = parseISO(event.event_date);
  const endDate = event.end_date ? parseISO(event.end_date) : null;
  const dateDisplay = endDate && !isSameDay(startDate, endDate) ? `${format(startDate, 'EEE d MMM')} – ${format(endDate, 'EEE d MMM yyyy')}` : format(startDate, 'EEE d MMM yyyy');
  const isCreatorOrAdmin = (!!user && user.id === event.user_id) || isAdmin;
  const booking = getBookingTarget(event);

  const handleBookingClick = () => {
    if (!booking.href) return;

    // Open immediately to preserve the user gesture and dodge mobile popup blockers.
    if (booking.external) {
      window.open(booking.href, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = booking.href;
    }

    // Log the analytics asynchronously in the background
    supabase.from('event_analytics_logs').insert([{
      event_id: getBaseEventId(event.id),
      user_id: user?.id || null,
      log_type: 'ticket_click',
    }]).then(({ error }) => {
      if (error) console.error('Error logging booking click:', error);
    });
  };

  const Content = (
    <div className="flex flex-col h-full min-h-0">
      <div className="relative flex-shrink-0">
        {event.image_url ? (
          <div className="w-full h-[200px] sm:h-[300px] overflow-hidden bg-secondary/20">
            <ResilientImage
              src={event.image_url}
              alt={event.event_name}
              className="image-fade-in"
              sizes="(max-width: 640px) 100vw, 720px"
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent"></div>
          </div>
        ) : (
          <div className="w-full h-32 sm:h-40">
            <EventCardFallback event={event} />
          </div>
        )}
        
        {!isMobile && (
          <DialogClose className="absolute top-4 right-4 rounded-full bg-black/20 hover:bg-black/40 p-2 text-white backdrop-blur-md transition-all z-50" aria-label="Close">
            <X className="h-5 w-5" />
          </DialogClose>
        )}

        <div className={event.image_url ? "absolute bottom-0 left-0 p-4 sm:p-6 w-full" : "p-4 sm:p-6 pt-6 sm:pt-8"}>
          <div className="flex flex-wrap gap-2 mb-2">
            {event.event_type && (
              <Badge variant="secondary" className="bg-background/90 text-primary border-none font-semibold px-2.5 py-0.5 text-xs">
                {event.event_type}
              </Badge>
            )}
          </div>
          <h2 className="text-3xl sm:text-4xl font-semibold mb-2 font-heading tracking-tight text-foreground leading-[1.05]">
            {event.event_name}
          </h2>
          <div className="flex flex-wrap items-center text-xs sm:text-sm gap-x-3 gap-y-1 text-muted-foreground font-medium">
            <span className="flex items-center"><Calendar className="mr-1.5 h-3.5 w-3.5 text-primary" /> {dateDisplay}</span>
            {event.event_time && <span className="flex items-center"><Clock className="mr-1.5 h-3.5 w-3.5 text-primary" /> {event.event_time}</span>}
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 py-4 sm:py-6 space-y-6 overflow-y-auto flex-grow min-h-0">
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-4">
            <h3 className="font-sans text-[11px] uppercase font-semibold tracking-[0.18em] text-muted-foreground">Location & Price</h3>
            {event.full_address && (
              <div className="space-y-3">
                <div className="flex items-start text-foreground group relative">
                  <MapPin className="mr-2 h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <button onClick={() => openInMaps(event.full_address!)} className="text-left hover:text-primary transition-colors leading-snug block">
                      {event.place_name && <span className="block font-bold mb-0.5 text-sm">{event.place_name}</span>}
                      <span className="text-xs text-muted-foreground group-hover:text-primary transition-colors">{event.full_address}</span>
                    </button>
                  </div>
                </div>
                
                {/* No stored coordinates means nothing to centre on, and the map no
                    longer geocodes on the user's behalf. The address above still
                    opens Google Maps. */}
                {typeof event.latitude === 'number' && typeof event.longitude === 'number' && (
                <div className="relative w-full aspect-[2/1] rounded-2xl overflow-hidden border border-border shadow-sm bg-secondary">
                  <Suspense fallback={<div className="h-full w-full animate-pulse bg-muted" />}>
                    <LeafletMap
                      events={[event]}
                      onViewDetails={() => {}}
                      className="h-full w-full"
                      zoom={15}
                      interactive={false}
                      showWatermark={false}
                    />
                  </Suspense>
                  <div 
                    className="absolute inset-0 bg-black/0 hover:bg-black/5 transition-colors flex items-center justify-center cursor-pointer z-10"
                    onClick={() => openInMaps(event.full_address!)}
                  >
                    <div className="bg-white/90 backdrop-blur-sm px-3 py-1.5 rounded-full shadow-lg opacity-0 hover:opacity-100 transition-opacity flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-primary">
                      <Navigation className="h-3 w-3" /> Get Directions
                    </div>
                  </div>
                </div>
                )}
              </div>
            )}
            {!event.full_address && event.place_name && (
              <button
                onClick={() => openInMaps([event.place_name, event.geographical_state].filter(Boolean).join(', '))}
                className="flex items-start text-left text-foreground hover:text-primary transition-colors"
              >
                <MapPin className="mr-2 h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
                <span className="font-bold text-sm leading-snug">
                  {event.place_name}{event.geographical_state ? <span className="font-normal text-muted-foreground"> · {event.geographical_state}</span> : null}
                </span>
              </button>
            )}
            {event.price && (
              <div className="flex items-center text-foreground">
                <DollarSign className="mr-2 h-4 w-4 text-primary flex-shrink-0" />
                <span className="font-bold text-sm">{formatPriceShort(event.price)}</span>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <h3 className="font-sans text-[11px] uppercase font-semibold tracking-[0.18em] text-muted-foreground">Organiser & Details</h3>
            {event.organizer_contact && (
              <div className="flex items-center text-foreground">
                <User className="mr-2 h-4 w-4 text-primary flex-shrink-0" />
                <span className="font-medium text-sm">{event.organizer_contact}</span>
              </div>
            )}
            {event.recurring_pattern && (
              <div className="flex items-center text-foreground">
                <Repeat className="mr-2 h-4 w-4 text-primary flex-shrink-0" />
                <span className="font-medium capitalize text-sm">Repeats {event.recurring_pattern.toLowerCase()}</span>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="rounded-full h-9 px-3.5 text-xs font-medium">
                    <CalendarPlus className="mr-1.5 h-3.5 w-3.5" /> Add to Calendar <ChevronDown className="ml-1.5 h-3 w-3 opacity-50" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="rounded-xl">
                  <DropdownMenuItem onClick={() => window.open(getGoogleCalendarUrl(event), '_blank')} className="cursor-pointer">
                    Google Calendar
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => downloadIcalFile(event)} className="cursor-pointer">
                    Download iCal File
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              
              {event.full_address && (
                <Button variant="outline" size="sm" onClick={handleCopyAddress} className="rounded-full h-9 px-3.5 text-xs font-medium">
                  {copiedAddress ? <Check className="mr-1.5 h-3.5 w-3.5 text-green-600" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                  {copiedAddress ? 'Copied!' : 'Copy Address'}
                </Button>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="font-sans text-[11px] uppercase font-semibold tracking-[0.18em] text-muted-foreground">About this event</h3>
          {event.description ? (
            <p className="text-foreground leading-relaxed whitespace-pre-wrap text-sm sm:text-base">
              {event.description}
            </p>
          ) : (
            <p className="text-muted-foreground leading-relaxed text-sm sm:text-base">
              No description has been added for this event yet.{' '}
              {booking.href ? (
                <>Check the <a href={booking.href} target="_blank" rel="noopener noreferrer" className="text-primary underline hover:no-underline">organiser's page</a> for full details.</>
              ) : (
                <>Check the organiser's page for full details.</>
              )}
            </p>
          )}
        </section>

        <button
          onClick={() => { onClose(); navigate(`/events/${getBaseEventId(event.id)}`); }}
          className="sm:hidden inline-flex items-center gap-1 text-sm font-semibold text-primary"
        >
          See the full event page →
        </button>

        {event.event_days && event.event_days.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-sans text-[11px] uppercase font-semibold tracking-[0.18em] text-muted-foreground">Daily Schedule</h3>
            <div className="space-y-2">
              {event.event_days.map((day) => (
                <div key={day.date} className="p-3 rounded-xl bg-secondary/30 space-y-1">
                  <p className="text-xs font-bold text-foreground">{format(parseISO(day.date), 'EEEE, d MMMM')}</p>
                  {(day.start_time || day.end_time) && (
                    <p className="text-xs text-muted-foreground font-medium">
                      {[day.start_time, day.end_time].filter(Boolean).join(' – ')}
                    </p>
                  )}
                  {day.notes && (
                    <p className="text-xs text-muted-foreground/70 italic">{day.notes}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {(event.special_notes || event.discount_code) && (
          <section className="bg-secondary/40 rounded-2xl p-5 space-y-4 border border-border/50">
            <h3 className="font-sans text-[11px] uppercase font-semibold tracking-[0.18em] text-muted-foreground">Good to know</h3>

            {event.discount_code && (
              <div className="flex flex-col sm:flex-row items-center gap-3 p-4 bg-background rounded-xl border border-dashed border-primary/30">
                <div className="flex-1 text-center sm:text-left">
                  <p className="text-[11px] font-semibold text-primary uppercase tracking-[0.18em] mb-0.5">SoulFlow code</p>
                  <code className="text-xl font-semibold text-foreground tracking-wider">{event.discount_code}</code>
                </div>
                <Button variant="outline" size="sm" onClick={() => handleCopyCode(event.discount_code!)} className="rounded-full min-w-[110px] h-9 text-xs font-medium">
                  {copiedCode ? <Check className="mr-1.5 h-3.5 w-3.5 text-green-600" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied!' : 'Copy Code'}
                </Button>
              </div>
            )}

            {event.special_notes && (
              <div className="flex items-start bg-yellow-500/5 p-4 rounded-xl border border-yellow-500/20">
                <Info className="mr-3 h-5 w-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-foreground/80 italic leading-relaxed">{event.special_notes}</p>
              </div>
            )}
          </section>
        )}
      </div>

      {isCreatorOrAdmin && (
        <div className="flex items-center gap-2 px-4 sm:px-6 py-2 border-t border-border/60 text-xs text-muted-foreground flex-shrink-0">
          <span className="mr-auto">You can manage this listing</span>
          <Button variant="ghost" size="sm" className="rounded-full h-8" onClick={() => { onClose(); navigate(`/edit-event/${getBaseEventId(event.id)}`); }}>
            <Edit className="mr-1.5 h-3.5 w-3.5" /> Edit
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="rounded-full h-8 text-destructive hover:text-destructive hover:bg-destructive/10">
                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="rounded-[1.75rem] w-[90vw] max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-heading text-2xl">Delete this event?</AlertDialogTitle>
                <AlertDialogDescription>It will be removed from SoulFlow for everyone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex-col sm:flex-row gap-2">
                <AlertDialogCancel className="rounded-full mt-0">Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} className="bg-destructive rounded-full">Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}

      <div className="flex items-center gap-2 p-4 sm:px-6 border-t border-border/60 bg-card mt-auto flex-shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div onClick={(e) => e.stopPropagation()}>
          <BookmarkButton eventId={event.id} size="icon" className="rounded-full h-11 w-11 bg-secondary" />
        </div>
        <ShareEventButton event={event} iconOnly className="rounded-full h-11 w-11 shrink-0 bg-secondary" />
        <Button variant="ghost" className="rounded-full h-11 px-4 text-sm hidden sm:inline-flex" onClick={() => { onClose(); navigate(`/events/${getBaseEventId(event.id)}`); }}>
          Full page
        </Button>
        {booking.href ? (
          <Button className="ml-auto rounded-full h-11 px-6 font-semibold shadow-md shadow-primary/25 max-w-[55%]" onClick={handleBookingClick}>
            <span className="truncate">{booking.label}</span> {booking.mode === 'link' ? <LinkIcon className="ml-2 h-4 w-4 shrink-0" /> : <User className="ml-2 h-4 w-4 shrink-0" />}
          </Button>
        ) : (
          <Button variant="outline" className="ml-auto rounded-full h-11 px-6" onClick={() => { onClose(); navigate(`/events/${getBaseEventId(event.id)}`); }}>
            View event page
          </Button>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={isOpen} onOpenChange={onClose}>
        <DrawerContent className="h-drawer rounded-t-[2.5rem] border-none shadow-2xl">
          <div className="flex items-center justify-between px-5 pt-1 pb-1 flex-shrink-0">
            <div className="w-8" />
            <DrawerClose asChild>
              <button aria-label="Close" className="rounded-full bg-muted/60 hover:bg-muted p-2 transition-colors">
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </DrawerClose>
          </div>
          <DrawerHeader className="sr-only">
            <DrawerTitle>{event.event_name}</DrawerTitle>
            <DrawerDescription>Event details for {event.event_name}</DrawerDescription>
          </DrawerHeader>
          {Content}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[720px] h-[90vh] max-h-[90vh] overflow-hidden bg-card p-0 border-none shadow-2xl flex flex-col rounded-[1.75rem] [&>button:last-child]:hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>{event.event_name}</DialogTitle>
          <DialogDescription>Event details for {event.event_name}</DialogDescription>
        </DialogHeader>
        {Content}
      </DialogContent>
    </Dialog>
  );
};

export default EventDetailDialog;