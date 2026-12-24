"""
URL configuration for innovyx_hrms project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path, include, re_path

from app.views import LoginAPIView
from innovyx_hrms import secure_media
from rest_framework_simplejwt.views import (
    # /api/token/ goes through LoginAPIView, which checks for inactive accounts and limits guesses
    TokenRefreshView,)
from django.conf import settings
from django.conf.urls.static import static
from rest_framework import permissions
from drf_yasg.views import get_schema_view
from drf_yasg import openapi

schema_view = get_schema_view(
   openapi.Info(
      title="INNOVYX_HRMS API",
      default_version='v1',
      description="API docs for your HRMS backend"),
   public=True,
   permission_classes=[permissions.AllowAny],
)



urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/token/', LoginAPIView.as_view(), name='token_obtain_pair'),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),


    path('app/', include('app.urls')),    
    path('employee/', include('employee.urls')),
    path('website/', include('website.urls')),
    path('notifications/', include('notifications.urls')),
    path('payroll-bridge/', include('payroll_bridge.urls')),


    path('swagger/', schema_view.with_ui('swagger', cache_timeout=0), name='schema-swagger-ui'),
    path('redoc/', schema_view.with_ui('redoc', cache_timeout=0), name='schema-redoc'),
    path('swagger.json', schema_view.without_ui(cache_timeout=0), name='schema-json'),

]
# Uploaded files: signed, expiring links for private files; /media/ answers only for public folders.
# Not limited to DEBUG, so a server where Django receives /media/ requests is protected too.
urlpatterns += [
    re_path(r'^files/(?P<token>[^/]+)/(?P<filename>[^/]*)$', secure_media.signed_file),
    path('app/file-session/', secure_media.FileSessionView.as_view()),
    re_path(r'^media/(?P<path>.+)$', secure_media.public_media),
]
