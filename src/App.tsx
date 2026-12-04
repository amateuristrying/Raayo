import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { BookmarksPage } from "@/pages/Bookmarks";
import { CategoriesPage } from "@/pages/Categories";
import { EventsPage } from "@/pages/Events";
import { ExplorePage } from "@/pages/Explore";
import { HomePage } from "@/pages/Home";
import { LandingPage } from "@/pages/LandingPage";
import { PortfolioPage } from "@/pages/Portfolio";
import { SearchPage } from "@/pages/Search";
import { WatchlistPage } from "@/pages/Watchlist";
import { InformationPage } from "@/pages/Information";
import { demoMode } from "@/lib/catalog";
import {
  CreateMarketPage,
  LivePortfolioPage,
  MyMarketsPage,
  ReviewPage,
  SavedPage,
} from "@/pages/Account";
import {
  CatalogPage,
  CategoryDetailPage,
  EventDetailPage,
  MarketDetailPage,
  UnavailablePage,
} from "@/pages/Catalog";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<AppLayout />}>
        <Route
          path="dashboard"
          element={
            demoMode ? (
              <HomePage />
            ) : (
              <CatalogPage kind="markets" title="India's outlook" />
            )
          }
        />
        <Route path="app" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="explore"
          element={
            demoMode ? (
              <ExplorePage />
            ) : (
              <CatalogPage kind="markets" title="Explore" />
            )
          }
        />
        <Route
          path="events"
          element={
            demoMode ? (
              <EventsPage />
            ) : (
              <CatalogPage kind="events" title="Events" />
            )
          }
        />
        <Route
          path="categories"
          element={
            demoMode ? (
              <CategoriesPage />
            ) : (
              <CatalogPage kind="categories" title="Categories" />
            )
          }
        />
        <Route path="categories/:slug" element={<CategoryDetailPage />} />
        <Route path="events/:slug" element={<EventDetailPage />} />
        <Route path="markets/:slug" element={<MarketDetailPage />} />
        <Route
          path="portfolio"
          element={demoMode ? <PortfolioPage /> : <LivePortfolioPage />}
        />
        <Route
          path="bookmarks"
          element={
            demoMode ? <BookmarksPage /> : <SavedPage kind="bookmarks" />
          }
        />
        <Route
          path="search"
          element={
            demoMode ? (
              <SearchPage />
            ) : (
              <CatalogPage kind="markets" title="Search" />
            )
          }
        />
        <Route
          path="watchlist"
          element={
            demoMode ? <WatchlistPage /> : <SavedPage kind="watchlist" />
          }
        />
        <Route
          path="create"
          element={demoMode ? <UnavailablePage /> : <CreateMarketPage />}
        />
        <Route
          path="my-markets"
          element={demoMode ? <UnavailablePage /> : <MyMarketsPage />}
        />
        <Route
          path="review"
          element={demoMode ? <UnavailablePage /> : <ReviewPage />}
        />
        <Route
          path="changelog"
          element={<InformationPage kind="changelog" />}
        />
        <Route path="learn" element={<InformationPage kind="learn" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
